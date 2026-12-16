import { onRequest } from "firebase-functions/v2/https";
import app from "./src/app.js";
import { REGION } from "./src/config.js";

export { setupFamily } from "./src/setup.js";

// The REST API as one Firebase Function. Firebase Hosting rewrites /api/** to it (firebase.json);
// the mobile app calls it by its full URL (VITE_API_URL).
export const api = onRequest({
  invoker: "public",
  region: REGION,
  maxInstances: 10,
}, app);
