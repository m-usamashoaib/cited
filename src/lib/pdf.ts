import "server-only";
import { extractText, getDocumentProxy } from "unpdf";

export class PdfError extends Error {}

/** Returns the text of each page, in order. */
export async function readPdfPages(bytes: Uint8Array): Promise<string[]> {
  if (!(bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46)) {
    throw new PdfError("That file isn't a PDF.");
  }
  try {
    // unpdf may transfer the buffer to its worker, so give it a copy.
    const pdf = await getDocumentProxy(bytes.slice());
    const { text } = await extractText(pdf, { mergePages: false });
    return text;
  } catch {
    throw new PdfError("Couldn't read that PDF. It may be encrypted or damaged.");
  }
}
