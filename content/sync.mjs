// Copies content/content.js into the frontend and the functions (they are built/deployed
// separately, so each needs its own copy).
//   node content/sync.mjs          write the copies
//   node content/sync.mjs --check  fail if a copy is out of date (CI)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const src = readFileSync(resolve(root, "content/content.js"), "utf8");
const header = "// GENERATED from content/content.js by `npm run sync-content`. Do not edit here.\n";
const targets = ["frontend/src/data/content.js", "functions/src/content.js"];
const check = process.argv.includes("--check");
let stale = false;
for (const t of targets) {
  const file = resolve(root, t);
  let current = null;
  try { current = readFileSync(file, "utf8"); } catch { /* missing */ }
  if (current === header + src) continue;
  if (check) { console.error(`${t} is out of date; run: npm run sync-content`); stale = true; continue; }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, header + src);
  console.log(`updated ${t}`);
}
if (stale) process.exit(1);
