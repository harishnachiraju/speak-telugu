// A learner's Speak Telugu progress and the rules that change it.
// Pure functions (no database): routes/learners.js loads a learner's progress from
// Firestore, applies one of these actions in a transaction, and saves it back.
//
// The client only ever says WHAT happened ("learned greetings.hello"); every id is checked against
// the content, and all XP, coins and badges are decided here.
import { AWARDS, DAILY_LIMITS, newlyEarnedBadges } from "./game.js";
import { CATEGORIES, STICKERS } from "./content.js";

const CATEGORY_IDS = new Set(CATEGORIES.map((c) => c.id));
export const PHRASES_TOTAL = CATEGORIES.find((c) => c.id === "phrases")?.items.length ?? 0;

// itemId -> { categoryId, builder }
const ITEMS = new Map();
for (const c of CATEGORIES) for (const it of c.items) ITEMS.set(it.id, { categoryId: c.id, builder: Boolean(c.builder) });

export class ProgressError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (msg) => { throw new ProgressError(400, msg); };
const item = (id) => (typeof id === "string" && ITEMS.get(id)) || bad("Unknown item");
const category = (v) => (CATEGORY_IDS.has(v) ? v : bad("Unknown category"));

export const emptyProgress = () => ({
  xp: 0, coins: 0, streakCount: 0, streakLast: null, showScript: false,
  totalCorrect: 0, totalAnswered: 0,
  learned: {},        // { [categoryId]: [itemId, ...] }
  badges: [],         // badge ids
  stickers: [],       // sticker ids
  quizBest: {},       // { [categoryId]: percent }
  builtPhrases: [],   // phrase ids
  recentActionIds: [], // last few clientActionIds, so a retried request isn't counted twice
});

const allLearned = (p) => Object.values(p.learned).flat();

/* ---------- retries: the same clientActionId is applied once ---------- */
const MAX_REMEMBERED_ACTIONS = 50;
export const cleanActionId = (v) => (typeof v === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(v) ? v : null);
export const seenAction = (p, id) => Boolean(id) && p.recentActionIds.includes(id);
export function rememberAction(p, id) {
  if (!id) return;
  p.recentActionIds.push(id);
  if (p.recentActionIds.length > MAX_REMEMBERED_ACTIONS) p.recentActionIds.splice(0, p.recentActionIds.length - MAX_REMEMBERED_ACTIONS);
}

// Each action changes p in place and returns what to add to today's daily log.
// ctx = { today, yesterday, log } where log is what today's daily log already holds.
export const actions = {
  ping(p, _body, { today, yesterday }) {
    if (p.streakLast !== today) {
      p.streakCount = p.streakLast === yesterday ? p.streakCount + 1 : 1;
      p.streakLast = today;
    }
    return {};
  },

  learn(p, body) {
    const { categoryId } = item(body.itemId);
    if (allLearned(p).includes(body.itemId)) return {};
    (p.learned[categoryId] ||= []).push(body.itemId);
    p.xp += AWARDS.learnWord.xp;
    p.coins += AWARDS.learnWord.coins;
    return { wordsLearned: 1, xpEarned: AWARDS.learnWord.xp };
  },

  // The client says which word it asked about and which one the child picked;
  // whether that is "correct" is decided here. Paid answers are capped per day.
  answer(p, body, { log = {} } = {}) {
    item(body.questionId);
    item(body.pickedId);
    const correct = body.questionId === body.pickedId;
    p.totalAnswered += 1;
    let xpEarned = 0;
    if (correct) {
      p.totalCorrect += 1;
      if ((log.quizCorrect ?? 0) < DAILY_LIMITS.correctAnswers) {
        xpEarned = AWARDS.correctAnswer.xp;
        p.xp += xpEarned;
        p.coins += AWARDS.correctAnswer.coins;
      }
    }
    return { quizAnswered: 1, quizCorrect: correct ? 1 : 0, xpEarned };
  },

  quizFinish(p, body, { log = {} } = {}) {
    const categoryId = category(body.categoryId);
    const percent = Math.max(0, Math.min(100, parseInt(body.percent, 10) || 0));
    p.quizBest[categoryId] = Math.max(p.quizBest[categoryId] ?? 0, percent);
    if ((log.quizFinished ?? 0) < DAILY_LIMITS.quizFinishes) p.coins += AWARDS.quizFinish.coins;
    return { quizFinished: 1 };
  },

  built(p, body) {
    const { categoryId, builder } = item(body.phraseId);
    if (!builder) bad("Not a phrase");
    if (p.builtPhrases.includes(body.phraseId)) return {};
    p.builtPhrases.push(body.phraseId);
    if (!allLearned(p).includes(body.phraseId)) (p.learned[categoryId] ||= []).push(body.phraseId);
    p.xp += AWARDS.buildSentence.xp;
    p.coins += AWARDS.buildSentence.coins;
    return { phrasesBuilt: 1, xpEarned: AWARDS.buildSentence.xp };
  },

  buy(p, body) {
    const sticker = STICKERS.find((s) => s.id === body.stickerId) ?? bad(body.stickerId ? "Unknown sticker" : "stickerId required");
    if (p.stickers.includes(sticker.id)) throw new ProgressError(409, "Already owned");
    if (p.coins < sticker.cost) bad("Not enough coins");
    p.stickers.push(sticker.id);
    p.coins -= sticker.cost; // the price comes from the server, never the client
    return {};
  },

  settings(p, body) {
    p.showScript = Boolean(body.showScript);
    return {};
  },
};

// After any change: award newly earned badges (and their coins). Returns the new badges.
export function awardBadges(p) {
  const bestQuiz = Object.values(p.quizBest).reduce((m, v) => Math.max(m, v), 0);
  const earned = newlyEarnedBadges({
    totalLearned: allLearned(p).length,
    streakCount: p.streakCount,
    bestQuiz,
    builtCount: p.builtPhrases.length,
    phrasesLearned: (p.learned.phrases || []).length,
    phrasesTotal: PHRASES_TOTAL,
    xp: p.xp,
  }, p.badges);
  if (earned.length) {
    p.badges.push(...earned.map((b) => b.id));
    p.coins += earned.length * AWARDS.badge.coins;
  }
  return earned;
}

// The progress object the app expects.
export function toClient(learner, p) {
  return {
    profileId: learner.id,
    name: learner.name,
    xp: p.xp,
    coins: p.coins,
    streak: { count: p.streakCount, last: p.streakLast },
    showScript: p.showScript,
    totalCorrect: p.totalCorrect,
    totalAnswered: p.totalAnswered,
    learned: p.learned,
    quizBest: p.quizBest,
    badges: p.badges,
    stickers: p.stickers,
    builtPhrases: p.builtPhrases,
  };
}
