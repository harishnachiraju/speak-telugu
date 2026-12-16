// Learners (the children) and their Speak Telugu progress.
//   families/{f}/learners/{id}              { name, color, order, createdAt }
//   families/{f}/progress/{id}              the progress document (see progress.js)
//   families/{f}/progress/{id}/days/{date}  one small document per day for the parent dashboard
// Only this API writes them; Firestore rules deny client writes.
import { Router } from "express";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../store.js";
import { requireAuth } from "../auth.js";
import { MAX_LEARNERS_PER_FAMILY } from "../config.js";
import { todayStr, yesterdayStr, addDays } from "../game.js";
import { familyTimeZone } from "../families.js";
import { actions, awardBadges, emptyProgress, toClient, cleanActionId, seenAction, rememberAction, ProgressError } from "../progress.js";

const PALETTE = ["#6366f1", "#f59e0b", "#10b981", "#ef4444", "#8b5cf6", "#ec4899", "#14b8a6", "#64748b", "#f97316", "#0ea5e9"];

const router = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch((e) => {
  if (e instanceof ProgressError) return res.status(e.status).json({ error: e.message });
  next(e);
});

router.use(requireAuth);

const family = (req) => db.doc(`families/${req.familyId}`);
const progressRef = (req, id) => family(req).collection("progress").doc(id);
const dayRef = (req, id, date) => progressRef(req, id).collection("days").doc(date);
const readProgress = (snap) => ({ ...emptyProgress(), ...(snap.exists ? snap.data() : {}) });

// The learner named in :id, if it belongs to this family; otherwise 404.
async function loadLearner(req, res) {
  const id = String(req.params.id || "");
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) { res.status(404).json({ error: "Profile not found" }); return null; }
  const snap = await family(req).collection("learners").doc(id).get();
  if (!snap.exists) { res.status(404).json({ error: "Profile not found" }); return null; }
  return { id, ...snap.data() };
}

// Apply one action to a learner's progress in a transaction: rules, badges, today's log, save.
// A request that carries a clientActionId already applied is answered without changing anything.
async function change(req, learner, action) {
  const tz = await familyTimeZone(req.familyId);
  const today = todayStr(tz);
  const yesterday = yesterdayStr(tz);
  const actionId = cleanActionId(req.body?.clientActionId);
  const ref = progressRef(req, learner.id);
  const dRef = dayRef(req, learner.id, today);
  return db.runTransaction(async (tx) => {
    const [pSnap, dSnap] = await tx.getAll(ref, dRef);
    const p = readProgress(pSnap);
    if (seenAction(p, actionId)) return { progress: toClient(learner, p), newBadges: [], duplicate: true };

    const delta = actions[action](p, req.body || {}, { today, yesterday, log: dSnap.exists ? dSnap.data() : {} });
    const newBadges = awardBadges(p);
    rememberAction(p, actionId);

    const { updatedAt, ...rest } = p;
    tx.set(ref, { ...rest, updatedAt: FieldValue.serverTimestamp() });
    const inc = Object.fromEntries(Object.entries(delta).filter(([, v]) => v).map(([k, v]) => [k, FieldValue.increment(v)]));
    if (Object.keys(inc).length) tx.set(dRef, { date: today, ...inc }, { merge: true });
    return { progress: toClient(learner, p), newBadges };
  });
}

/* ---------- learners ---------- */

// GET /api/v1/learners -> the family's children, with a progress summary
router.get("/", wrap(async (req, res) => {
  const snap = await family(req).collection("learners").orderBy("order").get();
  const learners = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const progress = learners.length ? await db.getAll(...learners.map((k) => progressRef(req, k.id))) : [];
  res.json({
    profiles: learners.map((k, i) => {
      const p = readProgress(progress[i]);
      return { id: k.id, name: k.name, xp: p.xp, coins: p.coins, streak: { count: p.streakCount, last: p.streakLast } };
    }),
  });
}));

// POST /api/v1/learners { name } -> add a child
router.post("/", wrap(async (req, res) => {
  const name = Array.from(String(req.body?.name || "").trim()).slice(0, 40).join("") || "Friend";
  const count = (await family(req).collection("learners").count().get()).data().count;
  if (count >= MAX_LEARNERS_PER_FAMILY) return res.status(409).json({ error: `A family can have up to ${MAX_LEARNERS_PER_FAMILY} children.` });
  const ref = family(req).collection("learners").doc();
  await ref.set({ name, color: PALETTE[count % PALETTE.length], order: Date.now(), createdAt: FieldValue.serverTimestamp() });
  res.status(201).json({ profile: { id: ref.id, name } });
}));

/* ---------- progress ---------- */

router.get("/:id/progress", wrap(async (req, res) => {
  const learner = await loadLearner(req, res); if (!learner) return;
  res.json({ progress: toClient(learner, readProgress(await progressRef(req, learner.id).get())) });
}));

const routes = [
  ["post", "/:id/streak/ping", "ping"],
  ["post", "/:id/learn", "learn"],
  ["post", "/:id/answer", "answer"],
  ["post", "/:id/quiz-finish", "quizFinish"],
  ["post", "/:id/built", "built"],
  ["post", "/:id/buy", "buy"],
  ["patch", "/:id/settings", "settings"],
];
for (const [method, path, action] of routes) {
  router[method](path, wrap(async (req, res) => {
    const learner = await loadLearner(req, res); if (!learner) return;
    res.json(await change(req, learner, action));
  }));
}

// GET /api/v1/learners/:id/daily-log?days=30 -> parent dashboard activity history (oldest first)
router.get("/:id/daily-log", wrap(async (req, res) => {
  const learner = await loadLearner(req, res); if (!learner) return;
  const days = Math.min(90, Math.max(1, parseInt(req.query.days, 10) || 30));
  const today = todayStr(await familyTimeZone(req.familyId));
  const dates = Array.from({ length: days }, (_, i) => addDays(today, i - (days - 1)));
  const snaps = await db.getAll(...dates.map((d) => dayRef(req, learner.id, d)));
  res.json({
    days: dates.map((date, i) => {
      const l = snaps[i].exists ? snaps[i].data() : {};
      return {
        date,
        wordsLearned: l.wordsLearned ?? 0,
        quizCorrect: l.quizCorrect ?? 0,
        quizAnswered: l.quizAnswered ?? 0,
        phrasesBuilt: l.phrasesBuilt ?? 0,
        xpEarned: l.xpEarned ?? 0,
      };
    }),
  });
}));

export default router;
