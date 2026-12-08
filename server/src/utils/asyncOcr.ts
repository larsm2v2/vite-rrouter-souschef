import { CloudTasksClient } from "@google-cloud/tasks";
import { Storage } from "@google-cloud/storage";

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} must be configured for async OCR`);
  return value;
}

export function asyncOcrEnabled(): boolean {
  return process.env.OCR_ASYNC_ENABLED === "true";
}

export function asyncOcrConfig() {
  const workerUrl = required("OCR_WORKER_URL");
  const url = new URL(workerUrl);
  if (url.protocol !== "https:" || url.search || url.hash) {
    throw new Error("OCR_WORKER_URL must be an HTTPS URL without query or fragment");
  }
  return {
    project: required("OCR_TASKS_PROJECT"),
    location: required("OCR_TASKS_LOCATION"),
    queue: required("OCR_TASKS_QUEUE"),
    bucket: required("OCR_TEMP_BUCKET"),
    serviceAccount: required("OCR_TASKS_SERVICE_ACCOUNT"),
    workerUrl,
  };
}

export function tempBucket() {
  return new Storage().bucket(required("OCR_TEMP_BUCKET"));
}

export async function uploadOcrImages(jobId: string, paths: string[]): Promise<string[]> {
  const bucket = tempBucket();
  const keys: string[] = [];
  try {
    for (const [index, filePath] of paths.entries()) {
      const key = `ocr/${jobId}/${index}`;
      keys.push(key);
      await bucket.upload(filePath, { destination: key, resumable: false });
    }
    return keys;
  } catch (error) {
    try {
      await deleteOcrImages(keys);
    } catch (cleanupError) {
      console.error("Failed to clean up temporary OCR uploads:", cleanupError);
    }
    throw error;
  }
}

export async function deleteOcrImages(keys: string[]): Promise<void> {
  const bucket = tempBucket();
  await Promise.all(keys.map((key) => bucket.file(key).delete({ ignoreNotFound: true })));
}

export async function enqueueOcrJob(jobId: string): Promise<void> {
  const config = asyncOcrConfig();
  const client = new CloudTasksClient();
  const parent = client.queuePath(config.project, config.location, config.queue);
  await client.createTask({
    parent,
    task: {
      name: client.taskPath(config.project, config.location, config.queue, `ocr-${jobId}`),
      httpRequest: {
        httpMethod: "POST",
        url: config.workerUrl,
        headers: { "Content-Type": "application/json" },
        body: Buffer.from(JSON.stringify({ jobId })),
        oidcToken: {
          serviceAccountEmail: config.serviceAccount,
          audience: config.workerUrl,
        },
      },
      dispatchDeadline: { seconds: 600 },
    },
  });
}
