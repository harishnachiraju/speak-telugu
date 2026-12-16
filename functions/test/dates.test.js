import { test } from "node:test";
import assert from "node:assert/strict";
import { dateStr, addDays, isValidTimeZone, pickTimeZone, DEFAULT_TIME_ZONE } from "../src/game.js";

const MEL = "Australia/Melbourne";
const cases = [
  ["2026-11-09T20:00:00Z", "2026-11-10", "7 am AEDT counts as today (UTC would say yesterday)"],
  ["2026-11-09T12:59:00Z", "2026-11-09", "11:59 pm AEDT"],
  ["2026-11-09T13:00:00Z", "2026-11-10", "midnight AEDT"],
  ["2026-06-15T13:59:00Z", "2026-06-15", "11:59 pm AEST (winter)"],
  ["2026-06-15T14:00:00Z", "2026-06-16", "midnight AEST"],
  ["2026-04-04T15:30:00Z", "2026-04-05", "night daylight saving ends"],
  ["2026-10-03T16:30:00Z", "2026-10-04", "night daylight saving starts"],
];
for (const [iso, want, why] of cases) {
  test(`dateStr (Melbourne): ${why}`, () => assert.equal(dateStr(new Date(iso), MEL), want));
}

test("every family gets its own midnight", () => {
  const t = new Date("2026-11-09T20:00:00Z");
  assert.equal(dateStr(t, MEL), "2026-11-10");
  assert.equal(dateStr(t, "UTC"), "2026-11-09");
  assert.equal(dateStr(t, "America/Los_Angeles"), "2026-11-09");
  assert.equal(dateStr(t, "Asia/Kolkata"), "2026-11-10"); // +05:30
  assert.equal(dateStr(new Date("2026-11-09T18:29:00Z"), "Asia/Kolkata"), "2026-11-09");
  assert.equal(dateStr(new Date("2026-11-09T18:30:00Z"), "Asia/Kolkata"), "2026-11-10");
});

test("time zone validation falls back safely", () => {
  assert.ok(isValidTimeZone("Europe/London"));
  assert.ok(!isValidTimeZone("Mars/Olympus_Mons"));
  assert.ok(!isValidTimeZone(""));
  assert.ok(!isValidTimeZone(null));
  assert.ok(!isValidTimeZone("x".repeat(100)));
  assert.equal(pickTimeZone("Europe/London"), "Europe/London");
  assert.equal(pickTimeZone("nonsense"), DEFAULT_TIME_ZONE);
  assert.equal(dateStr(new Date("2026-11-09T20:00:00Z"), "nonsense"), "2026-11-09"); // never throws
});

test("addDays crosses month, year and leap-day boundaries", () => {
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(addDays("2028-03-01", -1), "2028-02-29");
  assert.equal(addDays("2027-01-01", -1), "2026-12-31");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-11-09", -29), "2026-10-11");
});
