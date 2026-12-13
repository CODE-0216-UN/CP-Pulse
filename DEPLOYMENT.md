# CP Pulse — Deployment & Architecture Guide

## 1. System Overview
**CP Pulse** is a mobile-first competitive programming habit and contest tracking application.
- **Frontend**: React 19 + TypeScript + Tailwind CSS 4 + Vite PWA.
- **Backend**: Express on Node.js (`server.ts` / connect middleware in dev) serving full REST endpoints for widget summaries, contest discovery caching, test reminder dispatching, and leaderboard calculation.
- **Persistence & Auth**: Firebase Authentication (Google Sign-In) and Cloud Firestore with hardened zero-trust security rules (`firestore.rules`).

---

## 2. Firebase Configuration & Deployment

### Project Credentials
Firebase credentials are automatically read from `firebase-applet-config.json` at root:
```json
{
  "projectId": "...",
  "appId": "...",
  "apiKey": "...",
  "authDomain": "...",
  "firestoreDatabaseId": "...",
  "storageBucket": "...",
  "messagingSenderId": "..."
}
```
*Note: In the code, `getFirestore(app, firebaseConfig.firestoreDatabaseId)` is used to bind directly to the provisioned database instance.*

### Firestore Rules Deployment
Security rules are contained in `firestore.rules`.
To deploy rules manually with the Firebase CLI:
```bash
firebase deploy --only firestore:rules
```

### Firestore Indexes
Firestore automatically creates single-field indexes. For composite queries used in CP Pulse:
1. `practiceLogs`:
   - `userId` (Ascending) + `timestamp` (Descending)
2. `friendRequests`:
   - `toUserId` (Ascending) + `status` (Ascending)
   - `fromUserId` (Ascending) + `status` (Ascending)
3. `friendships`:
   - `users` (Array Contains) + `createdAt` (Descending)

---

## 3. PWA & Web Push Notification Setup

### PWA Installation
- Compliant Web App Manifest configured via `vite-plugin-pwa` in `vite.config.ts`.
- Icons provided: `public/icon.svg`, `public/pwa-192x192.png`, `public/pwa-512x512.png`, `public/pwa-maskable-512x512.png`, and `public/apple-touch-icon.png`.
- In-app install button (`PWAInstallButton`) automatically appears on Chrome/Android/Desktop and presents guided steps on iOS Safari ("Share" -> "Add to Home Screen").

### Firebase Cloud Messaging & Background Push Setup
CP Pulse supports standard Web Push via Firebase Cloud Messaging:
1. **Public VAPID Key**:
   - In Firebase Console, go to **Project Settings > Cloud Messaging > Web configuration > Web Push certificates**.
   - Copy your key pair and set `VITE_FIREBASE_VAPID_KEY="your-key"` in `.env`.
   - Client registers device tokens via `/api/fcm/register-token`.
2. **Service Account Credentials**:
   - In Firebase Console, go to **Project Settings > Service Accounts > Generate new private key**.
   - Provide the JSON as `FIREBASE_SERVICE_ACCOUNT_KEY` environment variable.
   - Enables authenticated background FCM dispatch and custom token minting for username+password accounts.
3. **Background Service Worker**:
   - Service worker at `/public/firebase-messaging-sw.js` handles push events when the browser or PWA is closed.
   - Cleans up invalid or expired registration tokens automatically during multicast dispatch.
4. **Honest Fallback Behavior**:
   - When FCM credentials or VAPID keys are unconfigured, the UI clearly displays "Not configured" rather than falsifying notification delivery. In-app notification inbox continues to work offline and in all browsers.

---

## 4. Username + Password Authentication & Security
In addition to Google Sign-In, CP Pulse provides email-free username + password authentication:
- **Zero Email Requirement**: Users create unique usernames with strong passwords.
- **Backend Custom Tokens**: Secured via scrypt password hashing + salt, with custom tokens minted by Firebase Admin.
- **Atomic Username Reservation**: Handled in `/usernames/{username}`.
- **One-Time Recovery Codes**: Generates 8 one-time hashed recovery codes (`CP-XXXX-XXXX`) for password resets without email. Downloaded as a text file on account creation.
- **Rate Limiting**: Persistent rate limiting on failed login attempts (locks after 5 failures for 15 minutes).
- **Session Revocation**: Password changes immediately revoke previous active sessions.
- **Strict Client Deny**: `/credentials`, `/recoveryCodes`, and `/rateLimits` are strictly blocked from client SDK access in `firestore.rules`.

---

## 5. Phone Home-Screen Widgets (Native Extension Phase)

An in-app card or PWA icon is not a real native phone lockscreen or homescreen widget. Real Android and iOS phone home-screen widgets operate within native OS sandboxes and require a companion native app extension.

### Secure Summary Data Interface
CP Pulse provides a dedicated summary endpoint:
```http
GET /api/widget-summary?userId={userId}&dailyStreak={n}&weeklyStreak={n}&weeklyTarget={n}&qualifyingDays={n}
```

#### Sample Response:
```json
{
  "version": "1.0",
  "generatedAt": "2026-09-30T09:20:00.751Z",
  "userId": "tourist",
  "streaks": {
    "currentDailyStreak": 5,
    "bestDailyStreak": 7,
    "currentWeeklyStreak": 3,
    "weeklyGoalProgress": "4 of 5 days",
    "weeklyPercent": 80
  },
  "nextContest": {
    "name": "Codeforces Round (Div. 2)",
    "platform": "Codeforces",
    "startTime": "2026-10-01T14:35:00.000Z",
    "minutesLeft": 840,
    "url": "https://codeforces.com"
  },
  "shortcuts": {
    "startPractice": "cppulse://practice",
    "viewContests": "cppulse://contests"
  },
  "refreshAdvice": {
    "minIntervalMinutes": 15,
    "appleWidgetKitTimelineBudget": "40-70 updates per day allowed by iOS",
    "androidWorkManagerConstraint": "Recommended 30-minute PeriodicWorkRequest"
  }
}
```

### Native Implementation Limitations:
1. **iOS WidgetKit (Swift / SwiftUI)**:
   - Uses `TimelineProvider`. Apple restricts timeline reloads to approximately **40–70 updates per day** per widget.
   - Continuous 1-second countdowns on phone lockscreens are not permitted by Apple battery management policies; instead, render a target timeline entry with `Text(targetDate, style: .relative)`.
2. **Android Glance / AppWidget (Kotlin)**:
   - Use `WorkManager` with a `PeriodicWorkRequest` (minimum 15-minute interval).
   - Ensure the app is excluded from aggressive OEM background battery killers.

---

## 5. Background Scheduler & Reminder Concurrency Safety

### Runtime Requirement
The CP Pulse scheduled reminder engine (`src/server/schedulerService.ts`) runs in-process inside the backend Node.js server.
- **Always-Running Server Required**: The in-process scheduler requires an always-running backend (such as a VM, container, or long-running process) and **cannot send reminders while the server is stopped, suspended, or sleeping**.
- **Serverless / Scale-to-Zero Environments**: In environments where the server suspends during inactivity, an external cron trigger (e.g. Cloud Scheduler, GitHub Actions cron, or an external uptime ping) must hit the server periodically to trigger scheduled ticks.

### Concurrency-Safe Atomic Lease & Retry Architecture
To ensure that multiple backend instances or concurrent scheduler ticks never dispatch duplicate reminders:
1. **Firestore Transaction Atomic Claim**: Reminders are claimed using a Firestore transaction on `/scheduledReminders/{userId}_{reminderKey}`.
2. **Claim Lease Expiry (5 minutes)**: If an instance crashes or hangs during dispatch, the claim lease automatically expires after 5 minutes, allowing a subsequent instance to re-claim.
3. **Controlled Retry with Backoff**: Failed reminder dispatches are recorded with status `'failed'`, triggering a 1-minute backoff before allowing up to 3 controlled retries.
4. **FCM Acceptance vs Device Delivery**: Acceptance by Firebase Cloud Messaging is recorded as `fcmAcceptedCount` and must not be described as confirmed delivery to the device screen. In-app inbox persistence (`inAppSaved`) is tracked independently.
5. **No False 'Sent' Marks**: If both in-app write and FCM dispatch fail, the reminder is never marked as 'sent'.

---

## 6. Codeforces Handle Policy & Server-Authoritative Validation

- **Mandatory Handle on Onboarding**: Real users must provide a valid Codeforces handle during onboarding. Other platforms (LeetCode, AtCoder, CodeChef, etc.) remain optional.
- **Server-Authoritative Validation**: Codeforces handles are validated against the official Codeforces REST API via `/api/users/onboarding` and `/api/users/update-profile`.
- **Public Profile Disclaimer**: Validating that a public Codeforces profile exists confirms account existence, but **does not prove ownership of the account**. Profiles are stamped as `profile_validated` or `self_reported`.
- **Direct-Write Bypass Prevention**: `firestore.rules` strictly prevents direct client writes from creating profiles without server onboarding or altering `codeforcesHandle` directly.
- **Data Preservation for Existing Users**: Existing users lacking a handle are guided via `GuideCodeforcesModal` without deleting or altering existing logs, solves, or streaks. Demo Mode remains fully functional without credentials.

---

## 7. Decoupled Deployment: Vercel Frontend + Oracle VM Backend

CP Pulse supports decoupled production deployment where the static React PWA is hosted on Vercel and the stateful Express API server & scheduler run on an Oracle Cloud Infrastructure (OCI) Always-Free VM.

### Architecture Overview
1. **Frontend (Vercel)**:
   - High-speed global edge CDN for static assets, PWA caching, and client routing.
   - Build command: `npm run build`
   - Output directory: `dist`
   - Environment variables:
     - `VITE_API_BASE_URL="https://api.yourdomain.com"` (points to the Oracle VM backend API domain).
   - Alternatively, same-origin proxying can be configured in `vercel.json`:
     ```json
     {
       "rewrites": [
         { "source": "/api/(.*)", "destination": "https://api.yourdomain.com/api/$1" },
         { "source": "/(.*)", "destination": "/index.html" }
       ]
     }
     ```

2. **Backend & Scheduler (Oracle VM)**:
   - Always-on OCI Compute instance (e.g. Ampere A1 or E2.1.Micro Always Free).
   - Hosts the Express server (`server.ts`) which runs the background reminder scheduler (`startScheduler()`).
   - The scheduler runs strictly in the always-on backend process, never inside Vercel frontend builds.
   - Cross-Origin Resource Sharing (CORS) is secured via `FRONTEND_ORIGINS` allowlist (e.g. `FRONTEND_ORIGINS="https://cp-pulse.vercel.app"`).

### Oracle VM Process Management

#### Option A: PM2 Process Manager
```bash
# 1. Install Node.js and PM2
sudo npm install -g pm2

# 2. Clone repository and install production dependencies
git clone <repo-url> /opt/cp-pulse
cd /opt/cp-pulse
npm ci
npm run build

# 3. Configure environment variables in /opt/cp-pulse/.env
PORT=3000
FRONTEND_ORIGINS="https://your-vercel-domain.vercel.app"
BACKEND_URL="https://api.yourdomain.com"
FIREBASE_SERVICE_ACCOUNT_KEY='{"type":"service_account",...}'
ACCOUNT_DELETION_RETRY_SECRET="replace-with-a-random-32-character-secret"

# 4. Start backend with PM2
pm2 start "npm start" --name cp-pulse
pm2 save
pm2 startup
```

#### Option B: systemd Service Unit
Create `/etc/systemd/system/cp-pulse.service`:
```ini
[Unit]
Description=CP Pulse Backend & Reminder Scheduler
After=network.target

[Service]
Type=simple
User=ubuntu
WorkingDirectory=/opt/cp-pulse
EnvironmentFile=/opt/cp-pulse/.env
ExecStart=/usr/bin/npm start
Restart=always
RestartSec=10
StandardOutput=syslog
StandardError=syslog
SyslogIdentifier=cp-pulse

[Install]
WantedBy=multi-user.target
```
Enable and start the service:
```bash
sudo systemctl daemon-reload
sudo systemctl enable cp-pulse
sudo systemctl start cp-pulse
```

### Nginx Reverse Proxy with SSL (Let's Encrypt)
Configure `/etc/nginx/sites-available/api.yourdomain.com`:
```nginx
server {
    server_name api.yourdomain.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```
Obtain free SSL certificate:
```bash
sudo certbot --nginx -d api.yourdomain.com
```

### OCI Ingress & Firewall Port Configuration
1. **OCI Console Ingress Rules**:
   - Go to **Networking > Virtual Cloud Networks > your-vcn > Security Lists > Default Security List**.
   - Add Ingress Rule:
     - Source CIDR: `0.0.0.0/0`
     - Destination Port Range: `80, 443`
     - Protocol: `TCP`
2. **VM Firewall (iptables / ufw)**:
   ```bash
   sudo ufw allow 80/tcp
   sudo ufw allow 443/tcp
   sudo ufw reload
   ```

---

## 8. Build and Execution Commands
- Development server: `npm run dev` (starts on port 3000 with HMR disabled)
- Typecheck & Lint: `npm run lint` or `npm run typecheck`
- Feature Test Suite: `npm run test:features`
- Firestore Rules Tests (Emulator): `npm run test:rules`
- Audit Defect Integration Suite: `npm run test:integration`
- Full Verification Suite: `npm run verify`
- Production Build: `npm run build`
- Production Server: `npm start`


## MongoDB storage migration

Firebase Authentication and Cloud Messaging remain on the existing Firebase project. The API owns all application data reads and writes. The API uses Firestore by default and enables MongoDB only when `CP_PULSE_DATABASE=mongodb`, `MONGODB_URI`, and `MONGODB_DATABASE` are set. Store connection credentials in the backend secrets.

Deploy and test the API with Firestore before enabling the frontend that depends on its storage endpoints. Test MongoDB in a separate database first. Run the following commands in an authorized environment with the existing Firebase Admin credentials and the private MongoDB connection. Use a fresh destination for the final copy.

```sh
node --import tsx scripts/migrate_firestore_to_mongo.ts --inventory
node --import tsx scripts/migrate_firestore_to_mongo.ts --copy
node --import tsx scripts/migrate_firestore_to_mongo.ts --verify
```

Pause Firestore writes from the API, scheduled jobs, and cached legacy frontend clients for the final copy and verification. The verification checks the document count and the contents at every source path, including nested collections. Resume writes on MongoDB only after verification succeeds. Pointing the API back to Firestore after accepting MongoDB writes requires reconciling those writes first.
