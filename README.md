# 🦜 చిలుక Telugu — Speak Telugu for Kids

A speak-first Telugu learning app for children. Every word leads with a picture, audio and a
"say it like this" guide, so no reading of the script is needed. Kids learn words, build spoken
sentences, and earn XP, levels, streaks, badges and stickers. Parents get a progress dashboard.

This is the standalone, commercial version of the Speak Telugu mini-app from
[kidshub](https://github.com/harishnachiraju/kidshub) (imported from kidshub `3214b5a`). It no longer
depends on the kidshub site, its Firebase project or its Activity Tracker.

| Layer | Tech |
| --- | --- |
| App | React 18 + Vite (`frontend/`), to be wrapped for Android with Capacitor |
| API | Express on a Firebase Function (`functions/`), REST under `/api/v1` |
| Accounts | Firebase Auth (Google). Each parent gets their own private family |
| Data | Firestore (only the API writes progress) |
| Content | `content/content.js`: 240 items in 8 topics, each with a stable id |

## How it works

- **A customer is a family.** The first sign-in calls the `setupFamily` function, which creates the
  parent's own family and stamps their token with `{ familyId, role: "parent" }`. Nobody can see another
  family's data (API checks the claim; Firestore rules back it up).
- **Children** are `families/{f}/learners/{id}` (up to 5 per family). Progress is
  `families/{f}/progress/{id}` plus one `days/{YYYY-MM-DD}` doc per day for the dashboard.
- **The server decides everything that earns rewards.** The app only reports what happened
  (`learned greetings.hello`, `picked X for question Y`); ids are checked against the content, quiz answers
  are judged on the server, repeatable rewards have daily limits (`DAILY_LIMITS` in `functions/src/game.js`),
  and prices come from the server.
- **Retries are safe.** Every change carries a `clientActionId`; replaying one changes nothing.
- **Days follow the family's time zone** (`families/{f}.timeZone`, set at signup from the device).
- **Content ids are forever.** Progress is saved against ids like `greetings.hello`. Edit
  `content/content.js`, run `npm run sync-content`, and bump `CONTENT_VERSION`. Never rename or reuse an id.

```
content/content.js        source of truth for words, phrases, badges, stickers (+ sync.mjs)
frontend/                 the app (React + Vite)
functions/                API + setupFamily (Firebase Functions, Node 22)
  src/progress.js           reward rules (pure functions, unit-tested)
  src/game.js               XP, daily limits, time zones, badges
  src/routes/               auth/me, learners (+ progress), content
tests/rules/              Firestore security-rules tests (emulator)
firestore.rules           clients can only READ their own family
```

## Local development

Needs Node 22 and Java 21+ (for the emulators).

```bash
npm run install:all
cp frontend/.env.example frontend/.env.local
cp functions/.env.example functions/.env
npm run emulators                     # Auth + Firestore + Functions emulators
cd functions && npm run dev           # API on http://localhost:4000 (in a second terminal)
cd frontend && npm run dev            # app on http://localhost:5173 (in a third)
```

Tests: `npm test` (unit + API tests, content check, rules tests). Unit and API tests need no emulator.

## API (`/api/v1`)

All except `health` and `content` need `Authorization: Bearer <Firebase ID token>`.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | liveness |
| GET | `/content` | all topics and items, with `version` |
| GET | `/auth/me` | who is signed in |
| GET / POST | `/learners` | list / add a child `{ name }` |
| GET | `/learners/:id/progress` | full progress |
| POST | `/learners/:id/streak/ping` | daily check-in |
| POST | `/learners/:id/learn` | `{ itemId }` |
| POST | `/learners/:id/answer` | `{ questionId, pickedId }` |
| POST | `/learners/:id/quiz-finish` | `{ categoryId, percent }` |
| POST | `/learners/:id/built` | `{ phraseId }` |
| POST | `/learners/:id/buy` | `{ stickerId }` |
| PATCH | `/learners/:id/settings` | `{ showScript }` |
| GET | `/learners/:id/daily-log?days=30` | dashboard history |

Change endpoints accept an optional `clientActionId` (8-64 chars, `A-Za-z0-9_-`) and return `{ progress, newBadges }`.

## Going live (one-time setup)

1. Create a Firebase project (Blaze plan) and set a budget alert. Keep a separate staging project.
2. Enable Authentication › Google. Add your domain to Authorized domains.
3. `firebase use --add` (the repo defaults to the emulator-only project `demo-speak-telugu`).
4. `npm run build && firebase deploy`.

## Roadmap

1. **Foundation** (done): standalone repo, self-serve families, stable content ids, server-side validation, daily limits, retry safety, per-family time zones.
2. **Audio and content:** native-speaker audio files (browser TTS needs a Telugu voice installed and fails silently), native-speaker review of the transliterations, more content.
3. **Billing and compliance:** Google Play Billing via RevenueCat, `families/{f}.plan` set by the server, free tier, parent gate, privacy policy, account deletion, Play Families/Data Safety forms.
4. **Android app:** Capacitor wrapper, native Google sign-in, Android back button, offline queue, Play Integrity / App Check.
5. **Closed beta** with a few Telugu-speaking families, then production.
