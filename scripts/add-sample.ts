// Adds a PDF as a shared sample document that every visitor can try and that never expires.
// Usage: npm run sample:add -- path/to/file.pdf ["Display name.pdf"]
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { collections, db, SAMPLE_OWNER } from "../src/lib/db";
import { deleteDocument, ingestPdf } from "../src/lib/ingest";

async function main() {
  const [path, displayName] = process.argv.slice(2);
  if (!path) throw new Error("Usage: npm run sample:add -- path/to/file.pdf [\"Display name.pdf\"]");
  const name = displayName ?? basename(path);

  // Replace an earlier sample with the same name.
  const { documents } = await collections();
  for (const old of await documents.find({ owner: SAMPLE_OWNER, name }).toArray()) {
    await deleteDocument(old._id);
    console.log(`Removed the previous "${name}".`);
  }

  const bytes = new Uint8Array(await readFile(path));
  const doc = await ingestPdf({ owner: SAMPLE_OWNER, name, bytes, keepForever: true });
  console.log(`Added sample "${doc.name}": ${doc.pages} pages, ${doc.chunks} chunks.`);
  await (await db()).client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
