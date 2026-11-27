import assert from "node:assert/strict";
import { test } from "node:test";
import { chunkPages, cleanPageText, TARGET } from "./chunk";

test("cleanPageText joins wrapped lines and hyphenated words", () => {
  assert.equal(cleanPageText("A long sen-\ntence that\nwraps.\n\nNew paragraph."), "A long sentence that wraps.\n\nNew paragraph.");
});

test("chunks never cross a page and keep their page number", () => {
  const page = "This is a sentence about risk management. ".repeat(120); // ~5,000 chars
  const chunks = chunkPages([page, "Short second page with enough text to keep around."]);
  const pages = new Set(chunks.map((c) => c.page));
  assert.deepEqual([...pages], [1, 2]);
  assert.ok(chunks.filter((c) => c.page === 1).length >= 3);
  for (const c of chunks) assert.ok(c.text.length <= TARGET, `chunk ${c.index} too long`);
});

test("consecutive chunks overlap so sentences at a boundary aren't lost", () => {
  const words = Array.from({ length: 900 }, (_, i) => `word${i}`).join(" ");
  const [a, b] = chunkPages([words]);
  const tailOfA = a.text.split(" ").slice(-5).join(" ");
  assert.ok(b.text.includes(tailOfA));
});

test("near-empty pages produce no chunks", () => {
  assert.deepEqual(chunkPages(["12", "   "]), []);
});

test("indexes are sequential across pages", () => {
  const chunks = chunkPages(["First page text that is long enough to keep.", "Second page text that is long enough to keep."]);
  assert.deepEqual(chunks.map((c) => c.index), [0, 1]);
});
