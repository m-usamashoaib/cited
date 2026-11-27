import { z } from "zod";
import { readableDocument } from "@/lib/access";
import { answer, retrieve, type Source } from "@/lib/answer";
import { friendlyError } from "@/lib/gemini";
import { consume, LimitError } from "@/lib/limits";
import { visitorId } from "@/lib/visitor";

export const maxDuration = 60;

const Body = z.object({
  docId: z.string(),
  question: z.string().trim().min(1).max(1000),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(8000) }))
    .max(20)
    .default([]),
});

/** One JSON object per line, so the client can render the answer as it streams. */
export type AskEvent =
  | { type: "sources"; sources: Source[] }
  | { type: "delta"; text: string }
  | { type: "done" }
  | { type: "error"; message: string };

export async function POST(request: Request) {
  const visitor = await visitorId();
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Ask a question (up to 1,000 characters)." }, { status: 400 });
  const { docId, question, history } = parsed.data;

  const doc = await readableDocument(docId, visitor);
  if (!doc) return Response.json({ error: "That document no longer exists." }, { status: 404 });

  let sources: Source[];
  try {
    await consume("question", visitor);
    sources = await retrieve(doc._id, question, history);
  } catch (err) {
    if (err instanceof LimitError) return Response.json({ error: err.message }, { status: 429 });
    const { status, message } = friendlyError(err);
    return Response.json({ error: message }, { status });
  }

  if (sources.length === 0) {
    return Response.json(
      { error: "This document is still being indexed. Try again in a few seconds." },
      { status: 503 },
    );
  }

  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: AskEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      send({ type: "sources", sources });
      try {
        for await (const text of answer(doc.name, question, history, sources)) send({ type: "delta", text });
        send({ type: "done" });
      } catch (err) {
        send({ type: "error", message: friendlyError(err).message });
      }
      controller.close();
    },
  });

  return new Response(body, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}
