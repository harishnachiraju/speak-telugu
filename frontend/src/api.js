// Thin client for the backend REST API (/api/v1).
// In dev, Vite proxies /api -> http://localhost:4000 (see vite.config.js). In the Android app, set
// VITE_API_URL to the full address (https://<your-domain>/api).
// Every request carries the Firebase sign-in.
import { idToken } from "./firebase.js";

const BASE = (import.meta.env.VITE_API_URL || "/api") + "/v1";

// Each change gets its own id, so a request that is retried is applied only once.
const actionId = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`);

async function request(method, path, body) {
  const token = await idToken();
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch (_) { /* no body */ }
  if (!res.ok) {
    const err = new Error((data && data.error) || `${method} ${path} failed (${res.status})`);
    err.status = res.status;
    err.code = data && data.code;
    throw err;
  }
  return data;
}

const change = (method, path, body = {}) => request(method, path, { ...body, clientActionId: actionId() });

export const api = {
  // who is signed in (sign-in itself happens with Firebase, see firebase.js)
  me: () => request("GET", "/auth/me"),

  // profiles (children)
  listProfiles: () => request("GET", "/learners"),
  createProfile: (name) => request("POST", "/learners", { name }),

  // progress (scoped to a profile). Items are named by their stable content ids.
  getProgress: (id) => request("GET", `/learners/${id}/progress`),
  pingStreak: (id) => change("POST", `/learners/${id}/streak/ping`),
  learn: (id, itemId) => change("POST", `/learners/${id}/learn`, { itemId }),
  answer: (id, questionId, pickedId) => change("POST", `/learners/${id}/answer`, { questionId, pickedId }),
  quizFinish: (id, categoryId, percent) => change("POST", `/learners/${id}/quiz-finish`, { categoryId, percent }),
  built: (id, phraseId) => change("POST", `/learners/${id}/built`, { phraseId }),
  buy: (id, stickerId) => change("POST", `/learners/${id}/buy`, { stickerId }),
  setSettings: (id, showScript) => change("PATCH", `/learners/${id}/settings`, { showScript }),

  // parent dashboard
  getDailyLog: (id, days = 30) => request("GET", `/learners/${id}/daily-log?days=${days}`),

  // content
  getContent: () => request("GET", "/content"),
};
