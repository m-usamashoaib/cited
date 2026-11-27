# Cited · Ask a PDF, get answers with page citations

Upload a PDF and ask questions about it. Answers come **only from the document**, and every claim links to the page it came from: click a citation and the PDF opens on that page with the quoted passage beside it.

Built with **Next.js 16, TypeScript, MongoDB Atlas Vector Search and Google Gemini**, as a retrieval-augmented generation (RAG) app.

**🔗 Live demo:** [cited-green.vercel.app](https://cited-green.vercel.app) · **👤 Author:** [Muhammad Usama Shoaib](https://m-usamashoaib.github.io)

![Next.js](https://img.shields.io/badge/Next.js-16-black) ![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6) ![MongoDB](https://img.shields.io/badge/MongoDB-Atlas%20Vector%20Search-47a248) ![Gemini](https://img.shields.io/badge/Google-Gemini-4285f4) ![License](https://img.shields.io/badge/license-MIT-blue)

## Features

- **Page-level citations:** every sentence that uses the document cites it as `[n]`, rendered as a `p.17` chip; clicking it opens the PDF on that page with the cited passage shown above it
- **Grounded answers:** the model answers only from retrieved excerpts and says so when the document doesn't cover the question, instead of guessing
- **Streaming responses:** answers stream in token by token over NDJSON, with the sources sent first
- **Follow-up questions:** "tell me more about the second one" works, because retrieval uses the previous question as context
- **Prompt-injection aware:** text inside the PDF is treated as content, never as instructions
- **Private, self-cleaning uploads:** each browser gets an anonymous id; visitors see only their own uploads plus shared samples, and MongoDB TTL indexes delete uploads after 24 hours
- **Free-tier friendly:** daily caps per visitor and for the whole demo, a chunk limit per upload, and retries that honour Gemini's `retryDelay`

## How it works

```
Upload                                         Ask
──────                                         ───
PDF ──► unpdf: text per page                   question (+ previous question)
    ──► chunks (~1,800 chars, 200 overlap,          │
        never crossing a page)                      ▼
    ──► gemini-embedding-2 (768 dims)          gemini-embedding-2
    ──► MongoDB: chunks + vectors,                  │
        PDF bytes, TTL expiry                       ▼
                                               $vectorSearch (top 6, filtered to this document)
                                                    │
                                                    ▼
                                               Gemini Flash-Lite, streamed:
                                               numbered excerpts in, [n] citations out
                                                    │
                                                    ▼
                                               UI maps [n] → page chip → PDF viewer at #page=N
```

Design choices worth calling out:

- **Chunks never cross a page boundary**, so every citation points at exactly one page.
- **Only the citations the model actually used** are shown under an answer, and `[n]` markers that don't match a real excerpt are dropped rather than rendered.
- **Model output is rendered as React nodes**, never as HTML, so a malicious PDF can't inject markup.
- **Nothing is half-saved:** a document record is written only after its chunks and file are stored.
- **No empty-index race:** Atlas indexes new vectors a few seconds after they're written, so an upload finishes only once its chunks are searchable, and retrieval retries briefly for brand-new documents.

## Tech stack

Next.js 16 (App Router, Route Handlers) · React 19 · TypeScript · MongoDB Atlas Vector Search · Google Gemini (`@google/genai`) · unpdf · Tailwind CSS v4 · Zod · Node test runner

## Project structure

```
src/
  app/api/documents/          upload (POST) and list (GET)
  app/api/documents/[id]/     delete; /file serves the PDF
  app/api/ask/                retrieval + streamed answer (NDJSON)
  components/workspace.tsx    sidebar, chat, PDF panel
  components/answer-text.tsx  Markdown subset + citation chips
  lib/chunk.ts                page-aware chunking (unit tested)
  lib/gemini.ts               embeddings, retries, friendly errors
  lib/answer.ts               vector search + grounded prompt
  lib/limits.ts               atomic daily caps
scripts/
  setup-db.ts                 TTL indexes + the Atlas vector index
  add-sample.ts               add a shared sample PDF
```

## Getting started

You need Node.js 20+, a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster (M0 supports Vector Search) and a free [Gemini API key](https://aistudio.google.com/apikey).

```bash
git clone https://github.com/m-usamashoaib/cited.git
cd cited
npm install
cp .env.example .env.local     # then fill in GEMINI_API_KEY and MONGODB_URI
npm run db:setup               # creates indexes, including the vector index
npm run sample:add -- path/to/some.pdf "Display name.pdf"   # optional
npm run dev                    # http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm test` | Unit tests for chunking |
| `npm run typecheck` | Generate route types and run `tsc` |
| `npm run db:setup` | Create TTL, lookup and vector search indexes |
| `npm run sample:add -- file.pdf` | Add a shared sample document that never expires |

Optional settings (models, retention, size and usage limits) are listed in [`.env.example`](.env.example).

## Deploying to Vercel

1. Import the repository in Vercel.
2. Add `GEMINI_API_KEY`, `MONGODB_URI` and `MONGODB_DB` as environment variables.
3. In Atlas, allow connections from Vercel (Network Access).
4. Deploy, then run `npm run db:setup` once from your machine against the same database.

## What I'd add next

- OCR for scanned PDFs (currently text-based PDFs only)
- Highlighting the cited passage inside the PDF itself, not just beside it
- Hybrid search (vector + keyword) for exact terms like section numbers
- An evaluation set of question/answer/page triples to measure retrieval quality

## License

MIT
