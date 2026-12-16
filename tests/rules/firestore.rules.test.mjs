// Security-rules tests on the Firestore emulator:
//   npm run test:rules        (needs Java 21+; CI runs this on every pull request)
import { test, before, after, beforeEach } from "node:test";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc, deleteDoc } from "firebase/firestore";

const F = "fam1";
let env;

const parent = () => env.authenticatedContext("p1", { familyId: F, role: "parent" }).firestore();
const otherFamily = () => env.authenticatedContext("x1", { familyId: "fam2", role: "parent" }).firestore();
const noClaims = () => env.authenticatedContext("n1").firestore(); // signed in, but no family yet
const removed = () => env.authenticatedContext("gone", { familyId: F, role: "parent" }).firestore(); // token still valid, member doc deleted
const anon = () => env.unauthenticatedContext().firestore();

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-speak-telugu",
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
  });
});
after(async () => { await env?.cleanup(); });

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, `families/${F}`), { name: "My family", timeZone: "UTC", plan: "free" });
    await setDoc(doc(db, `families/${F}/members/p1`), { role: "parent" });
    await setDoc(doc(db, `families/${F}/learners/k1`), { name: "Kid", color: "#6366f1", order: 1 });
    await setDoc(doc(db, `families/${F}/progress/k1`), { xp: 5 });
    await setDoc(doc(db, `families/${F}/progress/k1/days/2026-11-09`), { wordsLearned: 1 });
    await setDoc(doc(db, "users/p1"), { familyId: F });
  });
});

test("a parent reads their own family, learners and progress", async () => {
  const db = parent();
  await assertSucceeds(getDoc(doc(db, `families/${F}`)));
  await assertSucceeds(getDoc(doc(db, `families/${F}/learners/k1`)));
  await assertSucceeds(getDoc(doc(db, `families/${F}/progress/k1`)));
  await assertSucceeds(getDoc(doc(db, `families/${F}/progress/k1/days/2026-11-09`)));
  await assertSucceeds(getDoc(doc(db, `families/${F}/members/p1`)));
});

test("another customer's family is invisible", async () => {
  const db = otherFamily();
  await assertFails(getDoc(doc(db, `families/${F}`)));
  await assertFails(getDoc(doc(db, `families/${F}/learners/k1`)));
  await assertFails(getDoc(doc(db, `families/${F}/progress/k1`)));
  await assertFails(getDoc(doc(db, `families/${F}/progress/k1/days/2026-11-09`)));
});

test("signed-out visitors and accounts without a family see nothing", async () => {
  for (const db of [anon(), noClaims()]) {
    await assertFails(getDoc(doc(db, `families/${F}`)));
    await assertFails(getDoc(doc(db, `families/${F}/progress/k1`)));
  }
});

test("a removed member is locked out immediately", async () => {
  await assertFails(getDoc(doc(removed(), `families/${F}/progress/k1`)));
});

test("members see only their own members entry", async () => {
  await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), `families/${F}/members/p2`), { role: "parent" }));
  await assertFails(getDoc(doc(parent(), `families/${F}/members/p2`)));
});

test("clients can never write: progress, learners, family or members", async () => {
  const db = parent();
  await assertFails(setDoc(doc(db, `families/${F}/progress/k1`), { xp: 999999 }));
  await assertFails(updateDoc(doc(db, `families/${F}/progress/k1`), { coins: 999999 }));
  await assertFails(setDoc(doc(db, `families/${F}/progress/k1/days/2026-11-10`), { xpEarned: 500 }));
  await assertFails(setDoc(doc(db, `families/${F}/learners/k2`), { name: "Sneaky" }));
  await assertFails(deleteDoc(doc(db, `families/${F}/learners/k1`)));
  await assertFails(updateDoc(doc(db, `families/${F}`), { plan: "premium" }));
  await assertFails(setDoc(doc(db, `families/${F}/members/p9`), { role: "parent" }));
  await assertFails(setDoc(doc(db, "families/newfam"), { name: "mine" }));
});

test("the users collection is server-only", async () => {
  await assertFails(getDoc(doc(parent(), "users/p1")));
  await assertFails(setDoc(doc(parent(), "users/p1"), { familyId: "fam2" }));
});
