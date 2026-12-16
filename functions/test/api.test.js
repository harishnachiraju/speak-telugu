// End-to-end checks of the REST API: the real Express routes and rules, run against a small
// in-memory stand-in for Firestore and Firebase Auth (no emulator or network needed).
import { test, before, after, mock } from "node:test";
import assert from "node:assert/strict";

/* ---------- in-memory Firestore ---------- */
const data = new Map(); // "families/f1/learners/k1" -> object
const inc = (n) => ({ __inc: n });
const kids = (path) => [...data.keys()].filter((k) => k.startsWith(path + "/") && !k.slice(path.length + 1).includes("/"));
const snap = (path) => ({ id: path.split("/").pop(), exists: data.has(path), data: () => structuredClone(data.get(path)) });
function write(path, value, opts) {
  if (opts?.merge) {
    const cur = data.get(path) || {};
    for (const [k, v] of Object.entries(value)) cur[k] = v && v.__inc !== undefined ? (cur[k] || 0) + v.__inc : v;
    data.set(path, cur);
  } else data.set(path, structuredClone(value));
}
const docRef = (path) => ({
  path, id: path.split("/").pop(),
  collection: (n) => colRef(`${path}/${n}`),
  get: async () => snap(path),
  set: async (v, o) => write(path, v, o),
});
const colRef = (path) => ({
  doc: (id = `auto${data.size}-${Math.random().toString(36).slice(2, 8)}`) => docRef(`${path}/${id}`),
  orderBy: (f) => ({ get: async () => ({ docs: kids(path).map(snap).sort((a, b) => a.data()[f] - b.data()[f]) }) }),
  count: () => ({ get: async () => ({ data: () => ({ count: kids(path).length }) }) }),
});
const db = {
  doc: docRef,
  collection: colRef,
  getAll: async (...refs) => refs.map((r) => snap(r.path)),
  runTransaction: async (fn) => {
    const writes = [];
    const tx = {
      getAll: async (...refs) => refs.map((r) => snap(r.path)),
      set: (ref, v, o) => writes.push([ref.path, v, o]),
    };
    const out = await fn(tx);
    for (const w of writes) write(...w);
    return out;
  },
};

/* ---------- fake sign-ins ---------- */
const TOKENS = {
  "tok-a": { uid: "uA", familyId: "famA", role: "parent", email: "a@example.com", name: "A" },
  "tok-b": { uid: "uB", familyId: "famB", role: "parent", email: "b@example.com" },
  "tok-new": { uid: "uN", email: "n@example.com" }, // signed in, no family yet
};

mock.module("../src/store.js", { namedExports: { db } });
mock.module("firebase-admin/firestore", { namedExports: { FieldValue: { increment: inc, serverTimestamp: () => "TS" } } });
mock.module("firebase-admin/auth", {
  namedExports: { getAuth: () => ({ verifyIdToken: async (t) => { if (!TOKENS[t]) throw new Error("bad token"); return TOKENS[t]; } }) },
});

const { default: app } = await import("../src/app.js");
const { dateStr } = await import("../src/game.js");

let server, base;
before(async () => {
  data.set("families/famA", { name: "A", timeZone: "Australia/Melbourne", plan: "free" });
  data.set("families/famB", { name: "B", timeZone: "Pacific/Pago_Pago", plan: "free" });
  await new Promise((r) => { server = app.listen(0, "127.0.0.1", r); });
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});
after(() => server?.close());

async function call(token, method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}
const make = async (token, name) => (await call(token, "POST", "/learners", { name })).body.profile.id;

test("health and content are public; content carries ids and a version", async () => {
  assert.deepEqual((await call(null, "GET", "/health")).body, { ok: true });
  const { body } = await call(null, "GET", "/content");
  assert.ok(body.version >= 1);
  assert.equal(body.categories.length, 8);
  assert.equal(body.categories[0].items[0].id, "greetings.hello");
});

test("sign-in is required, and an account without a family is told so", async () => {
  assert.equal((await call(null, "GET", "/learners")).status, 401);
  assert.equal((await call("nope", "GET", "/learners")).status, 401);
  const r = await call("tok-new", "GET", "/learners");
  assert.equal(r.status, 403);
  assert.equal(r.body.code, "no-family");
});

test("customers can't see or change each other's children", async () => {
  const id = await make("tok-a", "Asha");
  assert.equal((await call("tok-a", "GET", "/learners")).body.profiles.length, 1);
  assert.deepEqual((await call("tok-b", "GET", "/learners")).body.profiles, []);
  assert.equal((await call("tok-b", "GET", `/learners/${id}/progress`)).status, 404);
  assert.equal((await call("tok-b", "POST", `/learners/${id}/learn`, { itemId: "greetings.hello" })).status, 404);
  assert.equal((await call("tok-b", "GET", `/learners/${id}/daily-log`)).status, 404);
});

test("learning: valid ids pay once, made-up ids are refused", async () => {
  const id = await make("tok-a", "Learner");
  let r = await call("tok-a", "POST", `/learners/${id}/learn`, { itemId: "greetings.hello" });
  assert.equal(r.status, 200);
  assert.equal(r.body.progress.xp, 5);
  assert.deepEqual(r.body.newBadges.map((b) => b.id), ["first"]);
  r = await call("tok-a", "POST", `/learners/${id}/learn`, { itemId: "greetings.hello" });
  assert.equal(r.body.progress.xp, 5);
  assert.equal((await call("tok-a", "POST", `/learners/${id}/learn`, { itemId: "greetings.nope" })).status, 400);
  assert.equal((await call("tok-a", "POST", `/learners/${id}/learn`, { itemId: "hello" })).status, 400);
  assert.equal((await call("tok-a", "POST", `/learners/${id}/learn`, {})).status, 400);
});

test("a retried request (same clientActionId) is applied once", async () => {
  const id = await make("tok-a", "Retry");
  const body = { questionId: "colors.red", pickedId: "colors.red", clientActionId: "retry-0001" };
  const first = await call("tok-a", "POST", `/learners/${id}/answer`, body);
  const again = await call("tok-a", "POST", `/learners/${id}/answer`, body);
  assert.equal(first.body.progress.xp, 10);
  assert.equal(again.body.progress.xp, 10);
  assert.equal(again.body.duplicate, true);
  assert.equal(again.body.progress.totalAnswered, 1);
  const next = await call("tok-a", "POST", `/learners/${id}/answer`, { ...body, clientActionId: "retry-0002" });
  assert.equal(next.body.progress.xp, 20);
});

test("quiz XP can't be farmed past the daily limit, and the server judges correctness", async () => {
  const id = await make("tok-a", "Farmer");
  const wrong = await call("tok-a", "POST", `/learners/${id}/answer`, { correct: true, questionId: "colors.red", pickedId: "colors.blue" });
  assert.equal(wrong.body.progress.xp, 0);
  let last;
  for (let i = 0; i < 65; i++) last = await call("tok-a", "POST", `/learners/${id}/answer`, { questionId: "colors.red", pickedId: "colors.red" });
  assert.equal(last.body.progress.xp, 600); // 60 paid answers x 10 XP
  assert.equal(last.body.progress.totalCorrect, 65);
  const log = (await call("tok-a", "GET", `/learners/${id}/daily-log?days=1`)).body.days[0];
  assert.equal(log.quizCorrect, 65);
  assert.equal(log.xpEarned, 600);
});

test("each family's day follows its own time zone", async () => {
  const a = await make("tok-a", "Melbourne kid");
  const b = await make("tok-b", "Samoa kid");
  const pa = (await call("tok-a", "POST", `/learners/${a}/streak/ping`)).body.progress;
  const pb = (await call("tok-b", "POST", `/learners/${b}/streak/ping`)).body.progress;
  assert.equal(pa.streak.last, dateStr(new Date(), "Australia/Melbourne"));
  assert.equal(pb.streak.last, dateStr(new Date(), "Pacific/Pago_Pago"));
  assert.equal(pa.streak.count, 1);
});

test("stickers are bought at the server's price", async () => {
  const id = await make("tok-b", "Shopper");
  await call("tok-b", "POST", `/learners/${id}/quiz-finish`, { categoryId: "greetings", percent: 100 }); // 5 coins + Sharp Ears badge (10)
  await call("tok-b", "POST", `/learners/${id}/learn`, { itemId: "greetings.hello" }); // 1 coin + First Word badge (10) = 26
  const buy = await call("tok-b", "POST", `/learners/${id}/buy`, { stickerId: "s1", cost: 0 });
  assert.equal(buy.status, 200);
  assert.equal(buy.body.progress.coins, 16); // the 10-coin sticker was charged, whatever "cost" the client sent
  assert.equal((await call("tok-b", "POST", `/learners/${id}/buy`, { stickerId: "s1" })).status, 409);
});

test("a family can have at most 5 children", async () => {
  const token = "tok-b";
  const have = (await call(token, "GET", "/learners")).body.profiles.length;
  for (let i = have; i < 5; i++) assert.equal((await call(token, "POST", "/learners", { name: `K${i}` })).status, 201);
  assert.equal((await call(token, "POST", "/learners", { name: "One too many" })).status, 409);
});

test("bad bodies don't crash the API", async () => {
  const res = await fetch(base + "/learners", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer tok-a" }, body: "{not json" });
  assert.equal(res.status, 400);
  const big = await fetch(base + "/learners", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer tok-a" }, body: JSON.stringify({ name: "x".repeat(50000) }) });
  assert.equal(big.status, 413);
});
