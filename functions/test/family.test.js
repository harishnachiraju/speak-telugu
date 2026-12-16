import { test } from "node:test";
import assert from "node:assert/strict";
import { newFamilyDoc } from "../src/families.js";

test("a new family starts on the free plan, with the caller's time zone", () => {
  const f = newFamilyDoc({ uid: "u1", timeZone: "Europe/London", now: "NOW" });
  assert.deepEqual(f, { name: "My family", timeZone: "Europe/London", plan: "free", createdBy: "u1", createdAt: "NOW" });
});

test("a bad or missing time zone from the client falls back to UTC", () => {
  assert.equal(newFamilyDoc({ uid: "u1", timeZone: "nonsense", now: 0 }).timeZone, "UTC");
  assert.equal(newFamilyDoc({ uid: "u1", now: 0 }).timeZone, "UTC");
});
