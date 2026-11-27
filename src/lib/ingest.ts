import "server-only";
import { Binary, ObjectId } from "mongodb";
import { chunkPages } from "./chunk";
import { config } from "./config";
import { collections, type DocumentRecord } from "./db";
import { embedDocumentChunks } from "./gemini";
import { PdfError, readPdfPages } from "./pdf";

type IngestInput = {
  owner: string;
  name: string;
  bytes: Uint8Array;
  /** Sample documents are kept; visitor uploads expire after the retention window. */
  keepForever?: boolean;
};

/** Parses, chunks, embeds and stores a PDF. Nothing is saved unless every step succeeds. */
export async function ingestPdf({ owner, name, bytes, keepForever = false }: IngestInput): Promise<DocumentRecord> {
  const pages = await readPdfPages(bytes);
  if (pages.length > config.maxPages) {
    throw new PdfError(`That PDF has ${pages.length} pages. The demo accepts up to ${config.maxPages}.`);
  }
  const chunks = chunkPages(pages);
  if (chunks.length === 0) {
    throw new PdfError("No selectable text found. Scanned PDFs (images of pages) aren't supported yet.");
  }
  if (chunks.length > config.maxChunks) {
    throw new PdfError("That PDF has more text than this free demo can index at once. Try a shorter document.");
  }

  const title = name.replace(/\.pdf$/i, "");
  const vectors = await embedDocumentChunks(title, chunks.map((c) => c.text));

  const _id = new ObjectId();
  const now = new Date();
  const expiresAt = keepForever ? undefined : new Date(now.getTime() + config.retentionHours * 60 * 60 * 1000);
  const expiry = expiresAt ? { expiresAt } : {};

  const doc: DocumentRecord = {
    _id,
    owner,
    name,
    pages: pages.length,
    chunks: chunks.length,
    bytes: bytes.byteLength,
    createdAt: now,
    ...expiry,
  };

  const c = await collections();
  await c.chunks.insertMany(chunks.map((ch, i) => ({ docId: _id, ...ch, embedding: vectors[i], ...expiry })));
  await c.files.insertOne({ _id, data: new Binary(bytes), ...expiry });
  // The document goes in last, so it never shows up in a list before its chunks exist.
  await c.documents.insertOne(doc);
  return doc;
}

export async function deleteDocument(id: ObjectId) {
  const c = await collections();
  await c.documents.deleteOne({ _id: id });
  await Promise.all([c.chunks.deleteMany({ docId: id }), c.files.deleteOne({ _id: id })]);
}

export function publicDocument(d: DocumentRecord) {
  return {
    id: d._id.toHexString(),
    name: d.name,
    pages: d.pages,
    sample: !d.expiresAt,
    createdAt: d.createdAt.toISOString(),
    expiresAt: d.expiresAt?.toISOString() ?? null,
  };
}
export type PublicDocument = ReturnType<typeof publicDocument>;
