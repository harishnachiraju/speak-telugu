import { Router } from "express";
import { CATEGORIES, CONTENT_VERSION } from "../content.js";

const router = Router();

// GET /api/v1/content -> all categories with their items (public; same data the app ships with)
const shaped = CATEGORIES.map((c, ci) => ({
  id: c.id, name: c.name, te: c.te, emoji: c.emoji, color: c.color, builder: Boolean(c.builder), sortOrder: ci,
  items: c.items.map((it, i) => ({ id: it.id, categoryId: c.id, te: it.te, say: it.say, en: it.en, emoji: it.emoji, words: it.words, sortOrder: i })),
}));

router.get("/", (_req, res) => res.json({ version: CONTENT_VERSION, categories: shaped }));

export default router;
