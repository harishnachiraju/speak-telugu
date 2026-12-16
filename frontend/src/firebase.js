// Firebase sign-in (Google). The first sign-in also creates the parent's own family
// (the setupFamily Cloud Function) and refreshes the token so it carries { familyId, role }.
import { initializeApp } from "firebase/app";
import {
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserPopupRedirectResolver,
  onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut, connectAuthEmulator,
} from "firebase/auth";
import { getFunctions, httpsCallable, connectFunctionsEmulator } from "firebase/functions";

const REGION = import.meta.env.VITE_FUNCTIONS_REGION || "australia-southeast1";

let auth = null;
let fns = null;

// The Firebase web config comes from VITE_FIREBASE_CONFIG (a JSON string; always used by the Android
// app and local dev). When it isn't set, the site is assumed to be on Firebase Hosting, which serves
// the config at /__/firebase/init.json.
async function loadConfig() {
  const inline = import.meta.env.VITE_FIREBASE_CONFIG;
  if (inline) return JSON.parse(inline);
  const res = await fetch("/__/firebase/init.json", { cache: "no-store" });
  if (!res.ok) throw new Error("This site isn't set up for sign-in yet (no Firebase web app).");
  const cfg = await res.json();
  // Sign in through the address the site was opened on, so Safari and iPad don't block it.
  if (!["localhost", "127.0.0.1"].includes(location.hostname)) cfg.authDomain = location.host;
  return cfg;
}

const ready = (async () => {
  const app = initializeApp(await loadConfig());
  auth = initializeAuth(app, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence],
    popupRedirectResolver: browserPopupRedirectResolver,
  });
  fns = getFunctions(app, REGION);
  if (import.meta.env.VITE_USE_EMULATORS === "1") {
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    connectFunctionsEmulator(fns, "127.0.0.1", 5001);
  }
})();

// Calls back with the Firebase user (or null) now and whenever it changes.
export async function watchUser(cb) {
  await ready;
  return onAuthStateChanged(auth, cb);
}

// Call straight from a tap: once Firebase is loaded the popup opens synchronously,
// which Safari needs to allow it. (Inside the Android app this is replaced by native Google sign-in.)
export function signInWithGoogle() {
  if (auth) return signInWithPopup(auth, new GoogleAuthProvider());
  return ready.then(() => signInWithPopup(auth, new GoogleAuthProvider()));
}

export async function signOutEverywhere() {
  await ready;
  return signOut(auth);
}

export async function idToken(forceRefresh = false) {
  await ready;
  return auth.currentUser ? auth.currentUser.getIdToken(forceRefresh) : null;
}

export async function claims(forceRefresh = false) {
  await ready;
  return auth.currentUser ? (await auth.currentUser.getIdTokenResult(forceRefresh)).claims : {};
}

// First sign-in: create this parent's own family (safe to call again), then pick up the new claims.
export async function setupFamily() {
  await ready;
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  await httpsCallable(fns, "setupFamily")({ timeZone });
  return claims(true);
}

export function friendlyAuthError(e) {
  const code = String(e?.code || "");
  if (code.includes("popup-closed-by-user") || code.includes("cancelled-popup-request")) return "Sign-in was cancelled.";
  if (code.includes("popup-blocked")) return "The browser blocked the sign-in window. Allow pop-ups for this site and try again.";
  if (code.startsWith("functions/") && !/internal|unavailable|deadline-exceeded|unknown/.test(code)) return e.message;
  if (/network|internal|unavailable/.test(code)) return "Couldn't reach the server. Check the internet connection and try again.";
  return e?.message || "Something went wrong.";
}
