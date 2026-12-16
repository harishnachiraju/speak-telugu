// Callable function: first sign-in creates the caller's own family.
//   setupFamily({ timeZone? }) -> { familyId, created }
// Anyone with a real (non-anonymous) account gets their own, private family. Calling it again
// returns the same family. It also stamps the sign-in token with { familyId, role: "parent" }
// (the client then refreshes its token).
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { getAuth } from "firebase-admin/auth";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "./store.js";
import { REGION } from "./config.js";
import { newFamilyDoc } from "./families.js";

export const setupFamily = onCall({ region: REGION, maxInstances: 5 }, async (req) => {
  const t = req.auth?.token;
  if (!t) throw new HttpsError("unauthenticated", "Sign in first.");
  if (t.firebase?.sign_in_provider === "anonymous") {
    throw new HttpsError("permission-denied", "Please sign in with Google to create your account.");
  }
  if (t.email && t.email_verified === false) {
    throw new HttpsError("failed-precondition", "Please verify your email address first.");
  }

  const uid = req.auth.uid;
  const { familyId, created } = await db.runTransaction(async (tx) => {
    const userRef = db.doc(`users/${uid}`);
    const user = await tx.get(userRef);
    if (user.exists && user.data().familyId) return { familyId: user.data().familyId, created: false };

    const ref = db.collection("families").doc();
    tx.create(ref, { ...newFamilyDoc({ uid, timeZone: req.data?.timeZone, now: FieldValue.serverTimestamp() }) });
    tx.set(ref.collection("members").doc(uid), {
      role: "parent", email: t.email || null, label: t.name || t.email || "Parent", createdAt: FieldValue.serverTimestamp(),
    });
    tx.set(userRef, { familyId: ref.id, createdAt: FieldValue.serverTimestamp() });
    return { familyId: ref.id, created: true };
  });

  if (t.familyId !== familyId || t.role !== "parent") {
    await getAuth().setCustomUserClaims(uid, { familyId, role: "parent" });
  }
  return { familyId, created };
});
