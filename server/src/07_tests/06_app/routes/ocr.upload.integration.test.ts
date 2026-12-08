import fs from "fs";
import path from "path";
import request from "supertest";
import { app } from "../../../05_frameworks/index";
import { generateAccessToken } from "../../../utils/jwt";
import { OcrError, recognizeImages } from "../../../utils/ocr";

jest.mock("../../../05_frameworks/pubsub/client", () => ({
  isPubSubAvailable: jest.fn().mockResolvedValue(false),
  publishOcrJob: jest.fn(),
}));
jest.mock("../../../utils/ocr", () => ({
  ...jest.requireActual("../../../utils/ocr"),
  recognizeImages: jest.fn(),
}));

const recognize = jest.mocked(recognizeImages);
const marker = `ocr-upload-test-${Date.now()}.png`;
const directory = path.join(process.cwd(), "data", "ocr");
const auth = `Bearer ${generateAccessToken(9001, "ocr-test@example.com", "OCR test")}`;

async function upload() {
  return request(app)
    .post("/api/ocr")
    .set("Authorization", auth)
    .attach("image", Buffer.from("test image"), {
      filename: marker,
      contentType: "image/png",
    });
}

afterEach(() => {
  recognize.mockReset();
  if (fs.existsSync(directory)) {
    for (const file of fs.readdirSync(directory)) {
      if (file.startsWith("9001_") && file.endsWith(`_${marker}`)) {
        fs.unlinkSync(path.join(directory, file));
      }
    }
  }
});

describe("OCR image upload", () => {
  it("returns a structured recipe from recognized text", async () => {
    recognize.mockResolvedValue(
      "Simple Pancakes\nServes 4\nIngredients\n1 1/2 cups flour\n1 egg\nInstructions\n1. Mix.\n2. Fry.",
    );
    const res = await upload();
    expect(res.status).toBe(200);
    expect(res.body.parsed.name).toBe("Simple Pancakes");
    expect(res.body.parsed.ingredients.default).toEqual([
      expect.objectContaining({ name: "flour", quantity: 1.5 }),
      expect.objectContaining({ name: "egg", quantity: 1 }),
    ]);
    expect(res.body.parsed.instructions).toHaveLength(2);
    expect(res.body.text).toContain("Ingredients");
    expect(res.body.imageUrls).toHaveLength(1);
  });

  it.each([
    ["NO_TEXT", 422],
    ["RECOGNITION_FAILED", 503],
  ] as const)("returns an error when OCR reports %s", async (code, status) => {
    recognize.mockRejectedValue(new OcrError("Image 1 could not be read", code));
    const res = await upload();
    expect(res.status).toBe(status);
    expect(res.body.message).toBe("Image 1 could not be read");
    expect(res.body.parsed).toBeUndefined();
  });
});
