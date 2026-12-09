import { deleteOcrImages, enqueueOcrJob, uploadOcrImages } from "../utils/asyncOcr";

const mockUpload = jest.fn();
const mockDelete = jest.fn();
const mockCreateTask = jest.fn();
jest.mock("@google-cloud/storage", () => ({
  Storage: jest.fn().mockImplementation(() => ({
    bucket: () => ({
      upload: mockUpload,
      file: (key: string) => ({ delete: (options: unknown) => mockDelete(key, options) }),
    }),
  })),
}));
jest.mock("@google-cloud/tasks", () => ({
  CloudTasksClient: jest.fn().mockImplementation(() => ({
    queuePath: () => "queue-path",
    taskPath: (_p: string, _l: string, _q: string, id: string) => `task/${id}`,
    createTask: mockCreateTask,
  })),
}));

beforeEach(() => {
  mockUpload.mockReset();
  mockDelete.mockReset();
  mockCreateTask.mockReset();
  Object.assign(process.env, {
    OCR_TASKS_PROJECT: "project",
    OCR_TASKS_LOCATION: "region",
    OCR_TASKS_QUEUE: "queue",
    OCR_TEMP_BUCKET: "bucket",
    OCR_TASKS_SERVICE_ACCOUNT: "tasks@example.com",
    OCR_WORKER_URL: "https://worker.example.com/",
  });
});

it("sends a named task with a private OIDC identity and only the job ID", async () => {
  await enqueueOcrJob("job-1");
  const request = mockCreateTask.mock.calls[0][0];
  expect(request.parent).toBe("queue-path");
  expect(request.task.name).toBe("task/ocr-job-1");
  expect(request.task.httpRequest.oidcToken).toEqual({
    serviceAccountEmail: "tasks@example.com",
    audience: "https://worker.example.com",
  });
  expect(JSON.parse(request.task.httpRequest.body.toString())).toEqual({ jobId: "job-1" });
});

it("cleans up every attempted object if an upload fails", async () => {
  mockUpload.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("upload failed"));
  await expect(uploadOcrImages("job-1", ["first", "second"])).rejects.toThrow("upload failed");
  expect(mockDelete).toHaveBeenCalledWith("ocr/job-1/0", { ignoreNotFound: true });
  expect(mockDelete).toHaveBeenCalledWith("ocr/job-1/1", { ignoreNotFound: true });
});

it("surfaces deletion failures for retry", async () => {
  mockDelete.mockRejectedValueOnce(new Error("delete failed"));
  await expect(deleteOcrImages(["ocr/job-1/0"])).rejects.toThrow("delete failed");
});
