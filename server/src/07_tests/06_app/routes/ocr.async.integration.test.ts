import fs from "fs/promises";
import request from "supertest";
import { randomUUID } from "crypto";
import { app } from "../../../05_frameworks/index";
import { pool } from "../../../05_frameworks/database/connection";
import { generateAccessToken } from "../../../utils/jwt";
import { OcrError, recognizeImages } from "../../../utils/ocr";
import { deleteOcrImages, enqueueOcrJob, uploadOcrImages } from "../../../utils/asyncOcr";
import { processTask, createOcrWorkerApp } from "../../../workers/ocr-task-worker";

jest.mock("../../../utils/asyncOcr", () => ({
  ...jest.requireActual("../../../utils/asyncOcr"),
  uploadOcrImages: jest.fn(async (id: string, paths: string[]) => paths.map((_, i) => `ocr/${id}/${i}`)),
  enqueueOcrJob: jest.fn(),
  deleteOcrImages: jest.fn(),
  tempBucket: jest.fn(() => ({
    file: () => ({ download: async ({ destination }: { destination: string }) => {
      await failDownload();
      await fs.writeFile(destination, "image");
    } }),
  })),
}));
jest.mock("../../../utils/ocr", () => ({
  ...jest.requireActual("../../../utils/ocr"),
  recognizeImages: jest.fn(),
}));
jest.mock("../../../05_frameworks/cleanRecipe/client", () => ({
  cleanRecipe: jest.fn(async (recipe) => recipe),
}));
const verifyToken = jest.fn();
const failDownload = jest.fn();
jest.mock("google-auth-library", () => ({
  OAuth2Client: jest.fn().mockImplementation(() => ({ verifyIdToken: verifyToken })),
}));

let owner: number;
let other: number;
const jobs: string[] = [];
const token = (id: number) => `Bearer ${generateAccessToken(id, "ocr@example.com", "OCR")}`;
const image = () => ({ filename: "image.png", contentType: "image/png" });

beforeAll(async () => {
  const users = await pool.query(
    "INSERT INTO users (email, display_name) VALUES ($1, 'OCR'), ($2, 'Other') RETURNING id",
    [`ocr-${randomUUID()}@example.com`, `other-${randomUUID()}@example.com`],
  );
  [owner, other] = users.rows.map((row) => row.id);
  Object.assign(process.env, {
    OCR_ASYNC_ENABLED: "true",
    OCR_TASKS_PROJECT: "test",
    OCR_TASKS_LOCATION: "test",
    OCR_TASKS_QUEUE: "test",
    OCR_TEMP_BUCKET: "test",
    OCR_TASKS_SERVICE_ACCOUNT: "worker@example.com",
    OCR_WORKER_URL: "https://worker.example.com",
  });
});

afterAll(async () => {
  await pool.query("DELETE FROM ocr_jobs WHERE job_id = ANY($1::text[])", [jobs]);
  await pool.query("DELETE FROM users WHERE id = ANY($1::int[])", [[owner, other]]);
  delete process.env.OCR_ASYNC_ENABLED;
});

beforeEach(() => {
  jest.mocked(enqueueOcrJob).mockReset();
  jest.mocked(deleteOcrImages).mockReset();
  jest.mocked(recognizeImages).mockReset();
  verifyToken.mockReset();
  failDownload.mockReset();
});

async function submit() {
  const response = await request(app).post("/api/ocr").set("Authorization", token(owner))
    .attach("image", Buffer.from("image"), image());
  expect(response.status).toBe(202);
  jobs.push(response.body.jobId);
  return response.body.jobId as string;
}

it("submits a private job, processes it and restricts status to the owner", async () => {
  const jobId = await submit();
  expect(enqueueOcrJob).toHaveBeenCalledWith(jobId);
  expect(uploadOcrImages).toHaveBeenCalled();
  expect((await request(app).get(`/api/ocr/status/${jobId}`).set("Authorization", token(other))).status).toBe(404);
  expect((await request(app).get(`/api/ocr/status/${jobId}`)).status).toBe(401);
  jest.mocked(recognizeImages).mockResolvedValue("Toast\nIngredients\n2 slices bread\nInstructions\n1. Toast bread.");
  await expect(processTask(jobId)).resolves.toBe("done");
  const result = await request(app).get(`/api/ocr/status/${jobId}`).set("Authorization", token(owner));
  expect(result.body).toMatchObject({ status: "completed", result: { name: "Toast" } });
  expect(result.body.filePaths).toBeUndefined();
  expect(deleteOcrImages).toHaveBeenCalledWith([`ocr/${jobId}/0`]);
  await processTask(jobId);
  expect(recognizeImages).toHaveBeenCalledTimes(1);
});

it("records an unreadable image failure and deletes the temporary object", async () => {
  const jobId = await submit();
  jest.mocked(recognizeImages).mockRejectedValue(new OcrError("No text found", "NO_TEXT"));
  await processTask(jobId);
  const result = await request(app).get(`/api/ocr/status/${jobId}`).set("Authorization", token(owner));
  expect(result.body).toMatchObject({ status: "failed", error: "No text found" });
  expect(deleteOcrImages).toHaveBeenCalledWith([`ocr/${jobId}/0`]);
});

it("retries object cleanup without reprocessing a completed job", async () => {
  const jobId = await submit();
  jest.mocked(recognizeImages).mockResolvedValue("Toast\nIngredients\n2 slices bread");
  jest.mocked(deleteOcrImages).mockRejectedValueOnce(new Error("cleanup unavailable"));
  await expect(processTask(jobId)).rejects.toThrow("cleanup unavailable");
  await expect(processTask(jobId)).resolves.toBe("done");
  expect(recognizeImages).toHaveBeenCalledTimes(1);
  expect(deleteOcrImages).toHaveBeenCalledTimes(2);
});

it("reports an enqueue failure without deleting inputs a task may be using", async () => {
  jest.mocked(enqueueOcrJob).mockRejectedValueOnce(new Error("queue unavailable"));
  const response = await request(app).post("/api/ocr").set("Authorization", token(owner))
    .attach("image", Buffer.from("image"), image());
  expect(response.status).toBe(503);
  const jobId = jest.mocked(enqueueOcrJob).mock.calls[0][0];
  jobs.push(jobId);
  expect(deleteOcrImages).not.toHaveBeenCalled();
  expect(recognizeImages).not.toHaveBeenCalled();
  const uploadedPath = jest.mocked(uploadOcrImages).mock.lastCall?.[1][0];
  expect(uploadedPath).toBeDefined();
  await expect(fs.access(uploadedPath!)).rejects.toThrow();
});

it("retries transient downloads without deleting inputs", async () => {
  const jobId = await submit();
  failDownload.mockRejectedValueOnce(new Error("storage unavailable"));
  await expect(processTask(jobId)).rejects.toThrow("storage unavailable");
  expect(deleteOcrImages).not.toHaveBeenCalled();
  jest.mocked(recognizeImages).mockResolvedValue("Toast\nIngredients\n2 slices bread");
  await expect(processTask(jobId)).resolves.toBe("done");
});

it("does not allow duplicate attempts to run concurrently", async () => {
  const jobId = await submit();
  let release!: () => void;
  let started!: () => void;
  const running = new Promise<void>((resolve) => { started = resolve; });
  jest.mocked(recognizeImages).mockImplementation(async () => {
    started();
    await new Promise<void>((resolve) => { release = resolve; });
    return "Toast\nIngredients\n2 slices bread";
  });
  const first = processTask(jobId);
  await running;
  await expect(processTask(jobId)).resolves.toBe("busy");
  release();
  await expect(first).resolves.toBe("done");
});

it("does not expose ownerless jobs", async () => {
  const jobId = await submit();
  await pool.query("UPDATE ocr_jobs SET user_id = NULL WHERE job_id = $1", [jobId]);
  expect((await request(app).get(`/api/ocr/status/${jobId}`).set("Authorization", token(owner))).status).toBe(404);
});

it("allows status polling beyond the upload limiter", async () => {
  const jobId = await submit();
  for (let i = 0; i < 21; i++) {
    const response = await request(app).get(`/api/ocr/status/${jobId}`).set("Authorization", token(owner));
    expect(response.status).toBe(200);
  }
});

it("rejects worker calls without a verified task identity", async () => {
  const worker = createOcrWorkerApp("https://worker.example.com", "worker@example.com");
  expect((await request(worker).post("/").send({ jobId: randomUUID() })).status).toBe(401);
  verifyToken.mockResolvedValue({ getPayload: () => ({ email: "other@example.com", email_verified: true }) });
  expect((await request(worker).post("/").set("Authorization", "Bearer token").send({ jobId: randomUUID() })).status).toBe(403);
  expect(verifyToken).toHaveBeenCalledWith({ idToken: "token", audience: "https://worker.example.com" });
});
