import { config } from "@/lib/config";
import { collections, SAMPLE_OWNER } from "@/lib/db";
import { friendlyError } from "@/lib/gemini";
import { ingestPdf, publicDocument } from "@/lib/ingest";
import { consume, LimitError } from "@/lib/limits";
import { PdfError } from "@/lib/pdf";
import { visitorId } from "@/lib/visitor";

// Embedding can wait out a free-tier rate limit, so allow more than a minute.
export const maxDuration = 120;

export async function GET() {
  const visitor = await visitorId();
  const { documents } = await collections();
  const docs = await documents
    .find({ owner: { $in: [visitor, SAMPLE_OWNER] } }, { sort: { createdAt: -1 }, limit: 50 })
    .toArray();
  return Response.json({ documents: docs.map(publicDocument) });
}

export async function POST(request: Request) {
  const visitor = await visitorId();
  const tooBig = `That file is too large. The demo accepts PDFs up to ${config.maxFileBytes / 1024 / 1024} MB.`;

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > config.maxFileBytes + 64 * 1024) return Response.json({ error: tooBig }, { status: 413 });

  let file: File | null = null;
  try {
    const form = await request.formData();
    const value = form.get("file");
    file = value instanceof File ? value : null;
  } catch {
    // fall through to the "no file" error
  }
  if (!file || file.size === 0) return Response.json({ error: "Choose a PDF to upload." }, { status: 400 });
  if (file.size > config.maxFileBytes) return Response.json({ error: tooBig }, { status: 413 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") {
    return Response.json({ error: "That file isn't a PDF." }, { status: 422 });
  }

  try {
    await consume("upload", visitor);
    const name = file.name.replace(/[^\w .()\-]+/g, "_").slice(0, 120) || "document.pdf";
    const doc = await ingestPdf({ owner: visitor, name, bytes });
    return Response.json({ document: publicDocument(doc) }, { status: 201 });
  } catch (err) {
    if (err instanceof PdfError) return Response.json({ error: err.message }, { status: 422 });
    if (err instanceof LimitError) return Response.json({ error: err.message }, { status: 429 });
    const { status, message } = friendlyError(err);
    return Response.json({ error: message }, { status });
  }
}
