// Creates the indexes Cited needs, including the Atlas Vector Search index.
// Run once per database: npm run db:setup
import { config } from "../src/lib/config";
import { collections, db, VECTOR_INDEX } from "../src/lib/db";

async function main() {
  const c = await collections();

  // TTL indexes: MongoDB deletes each record once its expiresAt passes.
  // Sample documents have no expiresAt, so they are kept.
  for (const col of [c.documents, c.files, c.chunks, c.usage]) {
    await col.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  }
  await c.documents.createIndex({ owner: 1, createdAt: -1 });
  await c.chunks.createIndex({ docId: 1 });
  console.log("Regular and TTL indexes ready.");

  const existing = await c.chunks.listSearchIndexes(VECTOR_INDEX).toArray();
  if (existing.length === 0) {
    await c.chunks.createSearchIndex({
      name: VECTOR_INDEX,
      type: "vectorSearch",
      definition: {
        fields: [
          { type: "vector", path: "embedding", numDimensions: config.embedDimensions, similarity: "cosine" },
          { type: "filter", path: "docId" },
        ],
      },
    });
    console.log(`Creating vector index "${VECTOR_INDEX}"...`);
  }

  // Atlas builds search indexes in the background; wait until queries can use it.
  for (let i = 0; i < 60; i++) {
    const [index] = (await c.chunks.listSearchIndexes(VECTOR_INDEX).toArray()) as { queryable?: boolean }[];
    if (index?.queryable) {
      console.log(`Vector index "${VECTOR_INDEX}" is ready.`);
      break;
    }
    await new Promise((r) => setTimeout(r, 5000));
  }

  const client = (await db()).client;
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
