import { execFile } from "child_process";
import { promisify } from "util";
import { normalizeIngredients } from "./normalizeIngredients";
import { parseRecipeText } from "./parseRecipeText";

const execFileAsync = promisify(execFile);

export class OcrError extends Error {
  constructor(
    message: string,
    public readonly code: "NO_TEXT" | "RECOGNITION_FAILED",
  ) {
    super(message);
    this.name = "OcrError";
  }
}

export async function recognizeImages(filePaths: string[]): Promise<string> {
  if (filePaths.length === 0) {
    throw new OcrError("No images were provided for OCR.", "RECOGNITION_FAILED");
  }
  const texts: string[] = [];
  for (const [index, filePath] of filePaths.entries()) {
    let text: string;
    try {
      const { stdout } = await execFileAsync(
        "tesseract",
        [filePath, "stdout", "-l", "eng"],
        { maxBuffer: 10 * 1024 * 1024 },
      );
      text = stdout.trim();
    } catch (error) {
      console.error(`OCR failed for image ${index + 1}:`, error);
      throw new OcrError(
        `Could not read image ${index + 1}. Check that it is a supported image and try again.`,
        "RECOGNITION_FAILED",
      );
    }
    if (!text) {
      throw new OcrError(
        `No text was found in image ${index + 1}. Try a clearer image.`,
        "NO_TEXT",
      );
    }
    texts.push(text);
  }
  return texts.join("\n\n");
}

export function parseOcrRecipe(text: string, note: string) {
  const parsed = parseRecipeText(text);
  return {
    ...parsed,
    cuisine: undefined,
    ingredients: normalizeIngredients(parsed.ingredients),
    instructions: parsed.instructions.length
      ? parsed.instructions
      : [{ number: 1, text }],
    notes: [...parsed.notes, note],
  };
}
