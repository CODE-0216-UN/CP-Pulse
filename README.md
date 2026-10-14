# CP Pulse — Competitive Programming Habit & Contest Tracker

**CP Pulse** is a mobile-first competitive programming habit and contest tracking application. It features persistent practice streaks, server-authoritative contest reminders, verified Codeforces history backfill, privacy-first friends leaderboards, and dual authentication (Google Sign-In or username + password with offline recovery codes).

---

## 1. Project Overview

- **Frontend**: React 19, TypeScript, Tailwind CSS, Vite PWA with offline caching.
- **Backend**: Express on Node.js (`server.ts`) serving server-authoritative REST APIs for user onboarding, profile updates, friend operations, widget data, and contest caching.
- **Database & Auth**: Cloud Firestore and Firebase Authentication with zero-trust security rules (`firestore.rules`).
- **Platform Architecture**: Decoupled deployment supported with React/PWA on Vercel and API backend on Render or an always-on VM.

---

## 2. Local Setup & Installation

### Prerequisites
- Node.js 22 LTS (22.12 or newer)
- npm 10+
- Java 21+ (required by the current Firebase Emulator Suite)

### Installation
Clone the repository and install dependencies cleanly:
```bash
npm ci
```

### Running Locally
To run the full-stack development server on port 3000:
```bash
npm run dev
```

To run the production Node.js server:
```bash
npm run build
npm start
```

---

## 3. Environment Variables

Create a `.env` file at the root. See `.env.example` for details:

```env
# Server port
PORT=3000

# Client API Base URL
# Leave empty ("") for same-origin or reverse-proxy deployments.
# For decoupled Vercel + Render deployments, set to the Render backend URL:
# VITE_API_BASE_URL="https://cp-pulse-backend.onrender.com"
VITE_API_BASE_URL=""

# Backend CORS Allowed Origins (comma-separated, no trailing slash)
FRONTEND_ORIGINS="http://localhost:3000,https://cp-pulse.vercel.app"

# Firebase Cloud Messaging Public VAPID Key (optional for Web Push)
VITE_FIREBASE_VAPID_KEY=""

# Firebase Admin Service Account Key JSON (for backend server-authoritative operations)
FIREBASE_SERVICE_ACCOUNT_KEY='{"type":"service_account",...}'

# 32+ character server-only secret for privileged deletion-job recovery
ACCOUNT_DELETION_RETRY_SECRET="replace-with-a-random-server-only-secret"
```

*Security Note: Never commit production service account JSON keys or secrets to version control. The client Firebase configuration in `firebase-applet-config.json` contains public client keys protected by Firestore security rules and App Check.*

---

## 4. Firebase Setup & Security

Before building, copy the public Firebase Web App values from Firebase Console into both:

- `firebase-applet-config.json` (the React app);
- `public/firebase-messaging-sw.js` (background web push).

These are public browser identifiers, not the private Admin service-account key. Keep the private service-account JSON only in the Render environment variable `FIREBASE_SERVICE_ACCOUNT_KEY`.

1. **Firestore Database**:
   - Provision a Cloud Firestore database.
   - Deploy security rules:
     ```bash
     firebase deploy --only firestore:rules
     ```
   - Rules strictly deny client direct writes to `friendRequests`, `friendships`, `blockedUsers`, `credentials`, `recoveryCodes`, and `rateLimits`.
2. **Firestore Indexes**:
   - Deploy composite indexes:
     ```bash
     firebase deploy --only firestore:indexes
     ```
3. **Authentication**:
   - Enable **Google** provider in Firebase Authentication.
   - Add your production domains (e.g. `your-app.vercel.app`) to **Authorized domains**.
   - Username/password authentication uses backend-minted custom tokens with salted scrypt hashing.

---

## 5. Test Commands

Run the full verification suite in order:
```bash
npm run test
```
This single command executes in order:
1. `npm run typecheck` — TypeScript strict type validation
2. `npm run test:features` — Mathematical, level, and feature unit tests
3. `npm run test:rules` — Firestore emulator security rules tests
4. `npm run test:integration` — Server HTTP handlers, account deletion, and backfill integration tests
5. `npm run build` — Production Vite bundle build

To run individual steps:
- `npm run typecheck`
- `npm run test:features`
- `npm run test:rules`
- `npm run test:integration`
- `npm run build`

---

## 6. Deployment Guides

### Vercel (Frontend PWA)
1. Import repository into Vercel.
2. Framework Preset: **Vite**.
3. Build Command: `npm run build`.
4. Output Directory: `dist`.
5. Environment Variables:
   - `VITE_API_BASE_URL`: URL of your Render backend (e.g. `https://cp-pulse-backend.onrender.com`).
6. `vercel.json` provides clean client-side routing fallback to `/index.html`.

### Render (Backend API)
1. Create a new **Web Service** on Render pointing to this repository.
2. Environment: **Node**.
3. Build Command: `npm ci && npm run build`.
4. Start Command: `npm start`.
5. Health Check Path: `/api/health`.
6. Environment Variables:
   - `NODE_ENV`: `production`
   - `PORT`: `3000`
   - `FRONTEND_ORIGINS`: `https://your-app.vercel.app`
   - `FIREBASE_SERVICE_ACCOUNT_KEY`: paste raw service account JSON string.
   - `ACCOUNT_DELETION_RETRY_SECRET`: a random 32+ character server-only value.

*Reminder on Render Free Tier*: Render free instances spin down after inactivity. While inactive, scheduled reminders cannot execute. A health-check ping may wake the service but does not guarantee exact reminder timing. Guaranteed delivery requires an always-on worker or an external authenticated scheduler.

---

## 7. Account Security & Recovery Code Behavior

CP Pulse offers email-free username + password accounts:
- **No Email Required**: Accounts require only a chosen username and password.
- **Offline Recovery Codes**: During account creation, eight one-time hashed recovery codes (`CP-XXXX-XXXX`) are generated.
- **One-Time Use**: Each code can be used exactly once to reset a password.
- **Hash Storage**: The server stores only SHA-256 hashes of the codes. Plaintext codes are never stored or logged.
- **Rate Limiting**: Password attempts and recovery attempts are persistently rate-limited (locked for 15 minutes after 5 consecutive failures).
- **Google Sign-In Accounts**: Users who sign in with Google use Google's standard account recovery.

---

## 8. License
MIT License.
