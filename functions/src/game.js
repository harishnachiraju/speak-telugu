import { BADGES } from "./content.js";

// XP rewards (kept server-side so they can't be tampered with from the client).
export const AWARDS = {
  learnWord: { xp: 5, coins: 1 },
  correctAnswer: { xp: 10, coins: 1 },
  quizFinish: { coins: 5 },
  buildSentence: { xp: 15, coins: 2 },
  badge: { coins: 10 },
};

// Per-learner, per-day limits on the rewards that can be repeated (learning a word or
// building a sentence is naturally limited: each item pays out once, ever).
export const DAILY_LIMITS = {
  correctAnswers: 60, // quiz answers that pay XP/coins per day
  quizFinishes: 10,   // finished rounds that pay coins per day
};

export const levelFromXp = (xp) => Math.floor(xp / 100) + 1;

/* ---------- days follow the family's own calendar ---------- */
// Each family stores an IANA time zone (families/{id}.timeZone, set at signup). Days, streaks and
// the daily log all use it, so a learner in London and one in Melbourne each get their own midnight.
export const DEFAULT_TIME_ZONE = "UTC";

export function isValidTimeZone(tz) {
  if (typeof tz !== "string" || tz.length === 0 || tz.length > 64) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}

// A client-supplied time zone, or the fallback if it isn't a real one.
export const pickTimeZone = (tz, fallback = DEFAULT_TIME_ZONE) => (isValidTimeZone(tz) ? tz : fallback);

const formatters = new Map();
function formatter(tz) {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
    formatters.set(tz, f);
  }
  return f;
}

// YYYY-MM-DD for the given instant, in the given time zone.
export function dateStr(date = new Date(), tz = DEFAULT_TIME_ZONE) {
  const p = Object.fromEntries(formatter(pickTimeZone(tz)).formatToParts(date).map(({ type, value }) => [type, value]));
  return `${p.year}-${p.month}-${p.day}`;
}

// Calendar arithmetic on a YYYY-MM-DD string (no time zone or DST involved).
export function addDays(ymd, n) {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export const todayStr = (tz) => dateStr(new Date(), tz);
export const yesterdayStr = (tz) => addDays(todayStr(tz), -1);

// Given a snapshot of a learner's stats and the badges they already own,
// return the badge definitions they have just earned.
export function newlyEarnedBadges(stats, ownedIds) {
  const conditions = {
    first: stats.totalLearned >= 1,
    streak3: stats.streakCount >= 3,
    perfect: stats.bestQuiz >= 100,
    ten: stats.totalLearned >= 10,
    builder: stats.builtCount >= 1,
    phrases: stats.phrasesTotal > 0 && stats.phrasesLearned >= stats.phrasesTotal,
    century: stats.xp >= 100,
    star: levelFromXp(stats.xp) >= 5,
  };
  return BADGES.filter((b) => conditions[b.id] && !ownedIds.includes(b.id));
}
