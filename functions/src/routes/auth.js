import { Router } from "express";
import { requireAuth } from "../auth.js";

// Sign-in itself happens in the app with Firebase; the family is created by the setupFamily function.
const router = Router();

// GET /api/v1/auth/me -> who is signed in
router.get("/me", requireAuth, (req, res) => {
  const { role, name, email } = req.who;
  res.json({ who: { role, name, email }, account: { email: email || name || "Parent" } });
});

export default router;
