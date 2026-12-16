// Firebase Admin: Firestore and Auth for the API.
// In Cloud Functions the project comes from the environment. Locally, set FIREBASE_PROJECT_ID
// (and either FIRESTORE_EMULATOR_HOST + FIREBASE_AUTH_EMULATOR_HOST for the emulators, or run
// `gcloud auth application-default login` to use a real project).
import { initializeApp, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

if (!getApps().length) {
  initializeApp(process.env.K_SERVICE ? undefined : { projectId: process.env.FIREBASE_PROJECT_ID || "demo-speak-telugu" });
}

export const db = getFirestore();
