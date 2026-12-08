import { execFile } from "child_process";
import { promisify } from "util";
import { OcrError, recognizeImages } from "../utils/ocr";

jest.mock("child_process", () => {
  const { promisify: actualPromisify } = jest.requireActual("util");
  const exec = jest.fn();
  Object.defineProperty(exec, actualPromisify.custom, { value: jest.fn() });
  return { execFile: exec };
});

const run: jest.Mock = Reflect.get(execFile, promisify.custom);

beforeEach(() => run.mockReset());

describe("recognizeImages", () => {
  it("preserves the order of multiple images", async () => {
    run
      .mockResolvedValueOnce({ stdout: "First page\n" })
      .mockResolvedValueOnce({ stdout: "\nSecond page" });
    await expect(recognizeImages(["first.png", "second.png"])).resolves.toBe(
      "First page\n\nSecond page",
    );
  });

  it("reports an unreadable page instead of returning a partial recipe", async () => {
    run
      .mockResolvedValueOnce({ stdout: "First page" })
      .mockResolvedValueOnce({ stdout: "  \n" });
    await expect(recognizeImages(["first.png", "second.png"])).rejects.toMatchObject({
      code: "NO_TEXT",
      message: expect.stringContaining("image 2"),
    });
  });

  it("reports an OCR execution failure", async () => {
    run.mockRejectedValue(new Error("binary unavailable"));
    const log = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      await expect(recognizeImages(["first.png"])).rejects.toBeInstanceOf(OcrError);
      await expect(recognizeImages(["first.png"])).rejects.toMatchObject({
        code: "RECOGNITION_FAILED",
      });
    } finally {
      log.mockRestore();
    }
  });
});
