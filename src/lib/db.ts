import "server-only";
import { MongoClient, type Binary, type Db, type ObjectId } from "mongodb";
import { config } from "./config";

export type DocumentRecord = {
  _id: ObjectId;
  /** Anonymous visitor id, or "sample" for the shared example documents. */
  owner: string;
  name: string;
  pages: number;
  chunks: number;
  bytes: number;
  createdAt: Date;
  /** Unset for sample documents, which never expire. */
  expiresAt?: Date;
};

export type FileRecord = {
  _id: ObjectId; // same id as the document
  data: Binary;
  expiresAt?: Date;
};

export type ChunkRecord = {
  _id?: ObjectId;
  docId: ObjectId;
  page: number;
  index: number;
  text: string;
  embedding: number[];
  expiresAt?: Date;
};

export type UsageRecord = {
  _id: string; // "<yyyy-mm-dd>:<kind>:<visitor|global>"
  count: number;
  expiresAt: Date;
};

export const SAMPLE_OWNER = "sample";
export const VECTOR_INDEX = "chunk_vectors";

const globalForMongo = globalThis as unknown as { _citedMongo?: Promise<MongoClient> };

function client(): Promise<MongoClient> {
  // Reuse one connection across hot reloads and warm serverless invocations.
  globalForMongo._citedMongo ??= new MongoClient(config.mongoUri, {
    appName: "cited",
    maxPoolSize: 5,
  }).connect();
  return globalForMongo._citedMongo;
}

export async function db(): Promise<Db> {
  return (await client()).db(config.dbName);
}

export async function collections() {
  const d = await db();
  return {
    documents: d.collection<DocumentRecord>("documents"),
    files: d.collection<FileRecord>("files"),
    chunks: d.collection<ChunkRecord>("chunks"),
    usage: d.collection<UsageRecord>("usage"),
  };
}
