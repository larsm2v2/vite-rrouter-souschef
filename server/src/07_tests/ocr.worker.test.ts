import { ocrJobRepository } from "../03_adapters/repositories/OcrJobRepository";
import { recognizeImages, OcrError } from "../utils/ocr";
import { processOcrJob } from "../workers/ocr-worker";

jest.mock("../03_adapters/repositories/OcrJobRepository", () => ({
  ocrJobRepository: { update: jest.fn().mockResolvedValue(undefined) },
}));
jest.mock("../utils/ocr", () => ({
  ...jest.requireActual("../utils/ocr"),
  recognizeImages: jest.fn(),
}));
jest.mock("../05_frameworks/cleanRecipe/client", () => ({
  cleanRecipe: jest.fn(async (recipe) => recipe),
}));

const update = jest.mocked(ocrJobRepository.update);
const recognize = jest.mocked(recognizeImages);

beforeEach(() => {
  update.mockClear();
  recognize.mockReset();
});

it("stores a structured recipe when OCR completes", async () => {
  recognize.mockResolvedValue(
    "Toast\nIngredients\n2 slices bread\nInstructions\n1. Toast the bread.",
  );
  await processOcrJob({ jobId: "job-1", filePaths: ["image.png"], timestamp: 0 });
  expect(update).toHaveBeenLastCalledWith(
    "job-1",
    expect.objectContaining({
      status: "completed",
      result: expect.objectContaining({
        name: "Toast",
        ingredients: { default: [expect.objectContaining({ name: "bread" })] },
      }),
    }),
  );
});

it("marks the job failed when OCR cannot read an image", async () => {
  recognize.mockRejectedValue(new OcrError("No text in image 1", "NO_TEXT"));
  await processOcrJob({ jobId: "job-2", filePaths: ["image.png"], timestamp: 0 });
  expect(update).toHaveBeenLastCalledWith(
    "job-2",
    expect.objectContaining({ status: "failed", error: "No text in image 1" }),
  );
});
