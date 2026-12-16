// Family documents: families/{familyId} { name, timeZone, plan, createdAt, createdBy }
import { db } from "./store.js";
import { DEFAULT_TIME_ZONE, pickTimeZone } from "./game.js";

const TTL_MS = 10 * 60 * 1000;
const cache = new Map(); // familyId -> { tz, at }

// The family's IANA time zone (cached per server instance for a few minutes).
export async function familyTimeZone(familyId) {
  const hit = cache.get(familyId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.tz;
  const snap = await db.doc(`families/${familyId}`).get();
  const tz = pickTimeZone(snap.exists ? snap.data().timeZone : null, DEFAULT_TIME_ZONE);
  cache.set(familyId, { tz, at: Date.now() });
  return tz;
}

// What a brand-new family looks like. `plan` is the subscription tier; the server (and only the
// server) changes it when billing is added.
export function newFamilyDoc({ uid, timeZone, now }) {
  return { name: "My family", timeZone: pickTimeZone(timeZone), plan: "free", createdBy: uid, createdAt: now };
}
