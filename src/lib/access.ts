import "server-only";
import { ObjectId } from "mongodb";
import { collections, SAMPLE_OWNER } from "./db";

/** Finds a document the visitor may read: their own upload or a shared sample. */
export async function readableDocument(id: string, visitor: string) {
  if (!ObjectId.isValid(id)) return null;
  const { documents } = await collections();
  return documents.findOne({ _id: new ObjectId(id), owner: { $in: [visitor, SAMPLE_OWNER] } });
}
