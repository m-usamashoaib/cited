import "server-only";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return value;
}

function int(name: string, fallback: number): number {
  const raw = process.env[name];
  const n = raw ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export const config = {
  get mongoUri() {
    return required("MONGODB_URI");
  },
  get geminiApiKey() {
    return required("GEMINI_API_KEY");
  },
  dbName: process.env.MONGODB_DB ?? "cited",
  chatModel: process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite",
  embedModel: process.env.GEMINI_EMBED_MODEL ?? "gemini-embedding-2",
  embedDimensions: 768,

  /** Uploaded documents (and their chunks) are deleted this long after upload. */
  retentionHours: int("RETENTION_HOURS", 24),
  maxFileBytes: int("MAX_FILE_MB", 4) * 1024 * 1024,
  maxPages: int("MAX_PAGES", 60),
  /** Free tier: 100 embedding requests per minute, so one upload stays under that. */
  maxChunks: int("MAX_CHUNKS", 90),

  /** Daily caps keep the public demo inside the Gemini free tier. */
  limits: {
    uploadsPerVisitor: int("LIMIT_UPLOADS_PER_VISITOR", 3),
    questionsPerVisitor: int("LIMIT_QUESTIONS_PER_VISITOR", 30),
    uploadsGlobal: int("LIMIT_UPLOADS_GLOBAL", 40),
    questionsGlobal: int("LIMIT_QUESTIONS_GLOBAL", 400),
  },
};
