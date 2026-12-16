// Sign-in for the API: a Firebase ID token in "Authorization: Bearer <token>".
// A signed-in parent has custom claims { familyId, role: "parent" }, set by the setupFamily function
// the first time they sign in. Every parent belongs to exactly one family (their own).
import { getAuth } from "firebase-admin/auth";
import "./store.js";

// Middleware: require a Firebase sign-in that belongs to a family; sets req.familyId and req.who.
export async function requireAuth(req, res, next) {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || "");
  if (!m) return res.status(401).json({ error: "Please sign in.", code: "signed-out" });

  let token;
  try {
    token = await getAuth().verifyIdToken(m[1]);
  } catch {
    return res.status(401).json({ error: "Your sign-in has expired. Please sign in again.", code: "signed-out" });
  }
  if (!token.familyId) {
    return res.status(403).json({ error: "Your account isn't set up yet. Please sign in again.", code: "no-family" });
  }
  req.familyId = token.familyId;
  req.who = { uid: token.uid, role: token.role || "parent", name: token.name || null, email: token.email || null };
  next();
}
