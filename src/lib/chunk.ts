export type PageChunk = { page: number; index: number; text: string };

// Roughly 400 tokens. Larger chunks mean fewer embedding calls, which matters on
// Gemini's free tier (100 embedding requests per minute, one per chunk).
export const TARGET = 1800; // characters
const OVERLAP = 200;
const MIN = 40; // skip near-empty fragments (page numbers, running headers)

/** Collapses the hard line breaks PDF extraction leaves inside paragraphs. */
export function cleanPageText(raw: string): string {
  return raw
    .replace(/\r/g, "")
    .replace(/-\n(?=[a-z])/g, "") // re-join hyphenated words
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/(?<!\n)\n(?!\n)/g, " ")
    .trim();
}

/**
 * Splits each page into overlapping chunks. Chunks never cross a page boundary,
 * so every chunk (and every citation built from it) points at exactly one page.
 */
export function chunkPages(pages: string[]): PageChunk[] {
  const chunks: PageChunk[] = [];
  pages.forEach((raw, i) => {
    const text = cleanPageText(raw);
    let start = 0;
    while (start < text.length) {
      let end = Math.min(start + TARGET, text.length);
      if (end < text.length) {
        // Prefer to break at a sentence end, then at any whitespace.
        const window = text.slice(start, end);
        const sentence = Math.max(window.lastIndexOf(". "), window.lastIndexOf("? "), window.lastIndexOf("! "));
        const space = window.lastIndexOf(" ");
        const cut = sentence > TARGET * 0.5 ? sentence + 1 : space > TARGET * 0.5 ? space : window.length;
        end = start + cut;
      }
      const piece = text.slice(start, end).trim();
      if (piece.length >= MIN) chunks.push({ page: i + 1, index: chunks.length, text: piece });
      if (end >= text.length) break;
      start = Math.max(end - OVERLAP, start + 1);
      // Start the overlap on a word boundary.
      const nextSpace = text.indexOf(" ", start);
      if (nextSpace !== -1 && nextSpace < end) start = nextSpace + 1;
    }
  });
  return chunks;
}
