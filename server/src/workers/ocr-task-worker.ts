import express from "express";
import { OAuth2Client } from "google-auth-library";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { pool } from "../05_frameworks/database/connection";
import { ocrJobRepository } from "../03_adapters/repositories/OcrJobRepository";
import { cleanRecipe } from "../05_frameworks/cleanRecipe/client";
import { deleteOcrImages, tempBucket } from "../utils/asyncOcr";
import { OcrError, parseOcrRecipe, recognizeImages } from "../utils/ocr";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function processTask(jobId: string): Promise<"busy" | "done"> {
  const connection = await pool.connect();
  let locked = false;
  try {
    const lock = await connection.query(
      "SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS locked",
      [jobId],
    );
    locked = lock.rows[0].locked;
    if (!locked) return "busy";

    const job = await ocrJobRepository.findByJobId(jobId);
    if (!job) return "done";
    const keys = job.filePaths ?? [];
    if (!keys.length || keys.some((key, index) => key !== `ocr/${jobId}/${index}`)) {
      throw new Error(`Invalid temporary image keys for OCR job ${jobId}`);
    }
    if (job.status === "completed" || job.status === "failed") {
      await deleteOcrImages(keys);
      return "done";
    }

    await ocrJobRepository.update(jobId, { status: "processing" });
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "souschef-ocr-"));
    const paths = keys.map((_, index) => path.join(directory, `${index}`));
    const started = Date.now();
    try {
      const bucket = tempBucket();
      for (const [index, key] of keys.entries()) {
        await bucket.file(key).download({ destination: paths[index] });
      }
      let text: string;
      try {
        text = await recognizeImages(paths);
      } catch (error) {
        if (!(error instanceof OcrError)) throw error;
        await ocrJobRepository.update(jobId, {
          status: "failed",
          error: error.message,
          processingTimeMs: Date.now() - started,
        });
        await deleteOcrImages(keys);
        return "done";
      }
      const parsed = parseOcrRecipe(text, "Imported via async OCR worker");
      const cleaned = await cleanRecipe(parsed);
      await ocrJobRepository.update(jobId, {
        status: "completed",
        ocrText: text,
        result: cleaned,
        processingTimeMs: Date.now() - started,
      });
      await deleteOcrImages(keys);
      return "done";
    } finally {
      for (const file of paths) await fs.rm(file, { force: true });
      await fs.rmdir(directory);
    }
  } finally {
    if (locked) {
      try {
        await connection.query("SELECT pg_advisory_unlock(hashtextextended($1, 0))", [jobId]);
      } catch (error) {
        console.error("Could not release OCR job lock:", error);
        connection.release(true);
        throw error;
      }
    }
    connection.release();
  }
}

export function createOcrWorkerApp(audience: string, serviceAccount: string) {
  const app = express();
  const auth = new OAuth2Client();
  app.use(express.json({ limit: "4kb" }));
  app.post("/", async (req, res) => {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!token) return res.sendStatus(401);
    try {
      const ticket = await auth.verifyIdToken({ idToken: token, audience });
      const payload = ticket.getPayload();
      if (payload?.email !== serviceAccount || !payload.email_verified) {
        return res.sendStatus(403);
      }
    } catch (error) {
      console.error("OCR worker token verification failed:", error);
      return res.sendStatus(401);
    }
    const jobId = req.body?.jobId;
    if (typeof jobId !== "string" || !uuid.test(jobId)) return res.sendStatus(400);
    try {
      const result = await processTask(jobId);
      return res.sendStatus(result === "busy" ? 503 : 204);
    } catch (error) {
      console.error(`OCR task ${jobId} failed; requesting retry:`, error);
      return res.sendStatus(503);
    }
  });
  return app;
}

if (require.main === module) {
  const audience = process.env.OCR_WORKER_URL;
  const serviceAccount = process.env.OCR_TASKS_SERVICE_ACCOUNT;
  if (!audience || !serviceAccount || !process.env.OCR_TEMP_BUCKET) {
    throw new Error("OCR_WORKER_URL, OCR_TASKS_SERVICE_ACCOUNT and OCR_TEMP_BUCKET are required");
  }
  const url = new URL(audience);
  if (url.protocol !== "https:" || url.pathname !== "/" || url.search || url.hash || url.username || url.password) {
    throw new Error("OCR_WORKER_URL must be the HTTPS origin of the worker service");
  }
  createOcrWorkerApp(url.origin, serviceAccount).listen(Number(process.env.PORT || 8080), () => {
    console.log("OCR task worker listening");
  });
}
