import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CATEGORIES, BADGES, STICKERS, CONTENT_VERSION } from "../src/content.js";

test("every item has a unique, well-formed, stable id that starts with its category", () => {
  const seen = new Set();
  for (const c of CATEGORIES) {
    assert.ok(c.items.length > 0, `${c.id} has items`);
    for (const it of c.items) {
      assert.match(it.id, /^[a-z]+\.[a-z0-9]+(-[a-z0-9]+)*$/, `bad id ${it.id}`);
      assert.ok(it.id.startsWith(`${c.id}.`), `${it.id} is not in ${c.id}`);
      assert.ok(!seen.has(it.id), `duplicate id ${it.id}`);
      seen.add(it.id);
      assert.ok(it.te && it.say && it.en && it.emoji, `${it.id} is missing a field`);
    }
  }
  assert.equal(seen.size, 240);
});

test("phrases carry the words for the sentence builder", () => {
  const phrases = CATEGORIES.find((c) => c.id === "phrases");
  assert.ok(phrases.builder);
  for (const it of phrases.items) assert.ok(Array.isArray(it.words) && it.words.length >= 2, it.id);
});

test("badges, stickers and a content version exist", () => {
  assert.ok(BADGES.length > 0 && STICKERS.length > 0);
  assert.ok(Number.isInteger(CONTENT_VERSION) && CONTENT_VERSION >= 1);
});

test("the copy in functions/src is identical to content/content.js (run npm run sync-content)", () => {
  const src = readFileSync(new URL("../../content/content.js", import.meta.url), "utf8");
  const copy = readFileSync(new URL("../src/content.js", import.meta.url), "utf8");
  assert.ok(copy.endsWith(src));
});
