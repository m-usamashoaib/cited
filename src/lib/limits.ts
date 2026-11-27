import "server-only";
import { collections } from "./db";
import { config } from "./config";

type Kind = "upload" | "question";

const caps: Record<Kind, { visitor: number; global: number }> = {
  upload: { visitor: config.limits.uploadsPerVisitor, global: config.limits.uploadsGlobal },
  question: { visitor: config.limits.questionsPerVisitor, global: config.limits.questionsGlobal },
};

export class LimitError extends Error {}

/**
 * Counts one use against today's per-visitor and global caps (UTC day).
 * Throws LimitError, without counting, when either cap is already reached.
 */
export async function consume(kind: Kind, visitor: string): Promise<void> {
  const { usage } = await collections();
  const day = new Date().toISOString().slice(0, 10);
  const expiresAt = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
  const keys = [
    { id: `${day}:${kind}:${visitor}`, cap: caps[kind].visitor, who: "you" },
    { id: `${day}:${kind}:global`, cap: caps[kind].global, who: "the demo" },
  ];

  const taken: string[] = [];
  for (const { id, cap, who } of keys) {
    // Increment only while below the cap; a missed match means the cap is reached.
    const res = await usage
      .findOneAndUpdate(
        { _id: id, count: { $lt: cap } },
        { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
        { upsert: true, returnDocument: "after" },
      )
      .catch((err: { code?: number }) => {
        if (err.code === 11000) return null; // upsert raced with an at-cap document
        throw err;
      });
    if (!res) {
      // Give back what this call already took.
      if (taken.length) await usage.updateMany({ _id: { $in: taken } }, { $inc: { count: -1 } });
      const noun = kind === "upload" ? "uploads" : "questions";
      throw new LimitError(
        who === "you"
          ? `You've reached today's limit of ${cap} ${noun} on this demo. It resets at midnight UTC.`
          : `The demo has reached today's limit of ${noun}. It resets at midnight UTC.`,
      );
    }
    taken.push(id);
  }
}
