import { test } from "node:test";
import assert from "node:assert/strict";
import {
  actions, awardBadges, emptyProgress, toClient, ProgressError, PHRASES_TOTAL,
  cleanActionId, seenAction, rememberAction,
} from "../src/progress.js";
import { DAILY_LIMITS } from "../src/game.js";
import { CATEGORIES } from "../src/content.js";

const days = { today: "2026-11-15", yesterday: "2026-11-14" };
const ids = (catId) => CATEGORIES.find((c) => c.id === catId).items.map((i) => i.id);

test("learning a word gives XP and coins once, and the First Word badge", () => {
  const p = emptyProgress();
  assert.deepEqual(actions.learn(p, { itemId: "greetings.hello" }), { wordsLearned: 1, xpEarned: 5 });
  assert.deepEqual(actions.learn(p, { itemId: "greetings.hello" }), {}); // already learned
  assert.equal(p.xp, 5);
  assert.deepEqual(p.learned, { greetings: ["greetings.hello"] });
  const earned = awardBadges(p);
  assert.deepEqual(earned.map((b) => b.id), ["first"]);
  assert.equal(p.coins, 1 + 10);
  assert.deepEqual(awardBadges(p), []); // never awarded twice
});

test("the category comes from the content, not from the client", () => {
  const p = emptyProgress();
  actions.learn(p, { itemId: "animals.cat", categoryId: "greetings" });
  assert.deepEqual(Object.keys(p.learned), ["animals"]);
});

test("streak: continues from yesterday, restarts after a gap, counts once a day", () => {
  const p = emptyProgress();
  actions.ping(p, {}, days);
  actions.ping(p, {}, days);
  assert.equal(p.streakCount, 1);
  p.streakLast = "2026-11-14"; p.streakCount = 2;
  actions.ping(p, {}, days);
  assert.equal(p.streakCount, 3);
  p.streakLast = "2026-11-01";
  actions.ping(p, {}, days);
  assert.equal(p.streakCount, 1);
});

test("quiz answers: the server decides what is correct", () => {
  const p = emptyProgress();
  assert.deepEqual(actions.answer(p, { questionId: "greetings.hello", pickedId: "greetings.hello" }), { quizAnswered: 1, quizCorrect: 1, xpEarned: 10 });
  assert.deepEqual(actions.answer(p, { questionId: "greetings.hello", pickedId: "greetings.yes" }), { quizAnswered: 1, quizCorrect: 0, xpEarned: 0 });
  assert.equal(p.totalAnswered, 2); assert.equal(p.totalCorrect, 1); assert.equal(p.xp, 10);
  // a client can no longer just claim "correct: true"
  assert.deepEqual(actions.answer(p, { correct: true, questionId: "greetings.hello", pickedId: "greetings.no" }), { quizAnswered: 1, quizCorrect: 0, xpEarned: 0 });
  assert.throws(() => actions.answer(p, { correct: true }), /Unknown item/);
});

test("quiz rewards stop at the daily limit", () => {
  const p = emptyProgress();
  const log = { quizCorrect: DAILY_LIMITS.correctAnswers };
  const out = actions.answer(p, { questionId: "colors.red", pickedId: "colors.red" }, { ...days, log });
  assert.deepEqual(out, { quizAnswered: 1, quizCorrect: 1, xpEarned: 0 });
  assert.equal(p.xp, 0); assert.equal(p.coins, 0);
  assert.equal(p.totalCorrect, 1); // still counted as a right answer
  const under = actions.answer(p, { questionId: "colors.red", pickedId: "colors.red" }, { ...days, log: { quizCorrect: DAILY_LIMITS.correctAnswers - 1 } });
  assert.equal(under.xpEarned, 10);
});

test("best quiz scores, and finishing pays coins only up to the daily limit", () => {
  const p = emptyProgress();
  assert.deepEqual(actions.quizFinish(p, { categoryId: "greetings", percent: 80 }, { ...days, log: {} }), { quizFinished: 1 });
  actions.quizFinish(p, { categoryId: "greetings", percent: 60 });
  actions.quizFinish(p, { categoryId: "greetings", percent: 500 });
  assert.equal(p.quizBest.greetings, 100);
  assert.equal(p.coins, 15);
  actions.quizFinish(p, { categoryId: "greetings", percent: 100 }, { ...days, log: { quizFinished: DAILY_LIMITS.quizFinishes } });
  assert.equal(p.coins, 15); // no coins past the limit
  assert.deepEqual(awardBadges(p).map((b) => b.id), ["perfect"]);
});

test("building a sentence counts once and marks the phrase learned", () => {
  const p = emptyProgress();
  const id = ids("phrases")[0];
  assert.deepEqual(actions.built(p, { phraseId: id }), { phrasesBuilt: 1, xpEarned: 15 });
  assert.deepEqual(actions.built(p, { phraseId: id }), {});
  assert.deepEqual(p.learned.phrases, [id]);
  assert.ok(awardBadges(p).some((b) => b.id === "builder"));
  assert.ok(PHRASES_TOTAL > 0);
  assert.throws(() => actions.built(p, { phraseId: "greetings.hello" }), /Not a phrase/);
  assert.throws(() => actions.built(p, { phraseId: "phrases.made-up" }), /Unknown item/);
});

test("learning every phrase earns the Conversationalist badge", () => {
  const p = emptyProgress();
  for (const id of ids("phrases")) actions.learn(p, { itemId: id });
  assert.ok(awardBadges(p).some((b) => b.id === "phrases"));
});

test("stickers: price from the server, no double buys, no overspending", () => {
  const p = emptyProgress();
  assert.throws(() => actions.buy(p, { stickerId: "s1" }), /Not enough coins/);
  p.coins = 12;
  actions.buy(p, { stickerId: "s1", cost: 0 }); // a client-sent cost is ignored
  assert.equal(p.coins, 2);
  assert.throws(() => actions.buy(p, { stickerId: "s1" }), (e) => e instanceof ProgressError && e.status === 409);
  assert.throws(() => actions.buy(p, { stickerId: "nope" }), /Unknown sticker/);
});

test("made-up ids can't pad a learner's progress", () => {
  const p = emptyProgress();
  assert.throws(() => actions.learn(p, { itemId: "greetings.not-a-word" }), /Unknown item/);
  assert.throws(() => actions.learn(p, { itemId: "x".repeat(500) }), /Unknown item/);
  assert.throws(() => actions.learn(p, {}), /Unknown item/);
  assert.throws(() => actions.learn(p, { itemId: { $ne: 1 } }), /Unknown item/);
  assert.throws(() => actions.quizFinish(p, { categoryId: "not-a-category", percent: 50 }), /Unknown category/);
  assert.deepEqual(p.learned, {});
});

test("retried requests: a clientActionId is remembered, and only the last 50 are kept", () => {
  assert.equal(cleanActionId("abc12345"), "abc12345");
  assert.equal(cleanActionId("short"), null);
  assert.equal(cleanActionId("has spaces here"), null);
  assert.equal(cleanActionId(42), null);
  const p = emptyProgress();
  assert.ok(!seenAction(p, "abc12345"));
  rememberAction(p, "abc12345");
  assert.ok(seenAction(p, "abc12345"));
  assert.ok(!seenAction(p, null));
  for (let i = 0; i < 60; i++) rememberAction(p, `action-${String(i).padStart(3, "0")}`);
  assert.equal(p.recentActionIds.length, 50);
  assert.ok(!seenAction(p, "abc12345"));
});

test("the app sees the same progress shape, without internal fields", () => {
  const p = emptyProgress();
  actions.settings(p, { showScript: 1 });
  rememberAction(p, "abc12345");
  const c = toClient({ id: "k1", name: "Kid" }, p);
  assert.deepEqual(Object.keys(c), ["profileId", "name", "xp", "coins", "streak", "showScript", "totalCorrect", "totalAnswered", "learned", "quizBest", "badges", "stickers", "builtPhrases"]);
  assert.equal(c.showScript, true);
  assert.deepEqual(c.streak, { count: 0, last: null });
});
