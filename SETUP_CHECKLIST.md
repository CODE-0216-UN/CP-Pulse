# CP Pulse — First Deployment Checklist

Follow these sections in order. Do not commit `.env` files or a Firebase Admin service-account JSON file.

## 1. Push the source to GitHub

Create a new private GitHub repository without a README, license, or `.gitignore. Then run these commands from the extracted project directory:

```bash
git init
git add .
git commit -m "Prepare CP Pulse for production"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPOSITORY.git
git push -u origin main
```

Open the repository's **Actions** tab and wait for the `Verify` workflow. It uses Node.js 22 and Java 21. Do not deploy if this workflow is red.

## 2. Create and connect Firebase

1. Create a new Firebase project.
2. Add a Firebase **Web App** and copy its public configuration values.
3. In **Authentication → Sign-in method**, enable Google. Add `localhost` and, after Vercel deployment, your exact Vercel domain to **Authorized domains**.
4. Create Firestore in Native mode. Choose the production region carefully because moving an existing database later is not a normal configuration change.
5. Replace the placeholders in both:
   - `firebase-applet-config.json`
   - `public/firebase-messaging-sw.js`
6. Also configure these browser variables on Vercel (recommended):

```text
VITE_FIREBASE_API_KEY
VITE_FIREBASE_AUTH_DOMAIN
VITE_FIREBASE_PROJECT_ID
VITE_FIREBASE_STORAGE_BUCKET
VITE_FIREBASE_MESSAGING_SENDER_ID
VITE_FIREBASE_APP_ID
VITE_FIREBASE_VAPID_KEY
```

The Firebase web API key is a public browser identifier; it is not an Admin credential. Firestore rules and allowed domains protect the application. Never put a service-account private key in any `VITE_` variable, browser file, GitHub commit, or Vercel frontend variable.

Install the Firebase CLI locally, select the new project, and deploy the checked-in rules and indexes:

```bash
npm install -g firebase-tools
firebase login
firebase use --add
firebase deploy --only firestore:rules,firestore:indexes
```

For push notifications, create a Web Push certificate in **Project settings → Cloud Messaging**. Put its public VAPID key in `VITE_FIREBASE_VAPID_KEY`. Push is optional; in-app notifications still work without it.

## 3. Deploy the backend to Render

Create a Render **Web Service** from the GitHub repository.

```text
Runtime: Node
Build command: npm ci && npm run build
Start command: npm start
Health check: /api/health
```

Add these Render environment variables:

```text
NODE_ENV=production
FIREBASE_PROJECT_ID=your-firebase-project-id
FIRESTORE_DATABASE_ID=(default)
FIREBASE_SERVICE_ACCOUNT_KEY={the complete Admin SDK service-account JSON}
ACCOUNT_DELETION_RETRY_SECRET={a new random secret of at least 32 characters}
FRONTEND_ORIGINS=https://your-app.vercel.app
```

Generate the Admin JSON from **Firebase Console → Project settings → Service accounts → Generate new private key**. Paste the complete JSON as the Render secret value. Do not save that JSON inside the project.

For the first Render deployment, `FRONTEND_ORIGINS` may temporarily contain the Vercel URL you expect to use. After Vercel assigns the actual URL, return to Render, set the exact origin, and redeploy.

Render's free service can sleep. Normal API calls will wake it, but exact-time background reminders and uninterrupted scheduled jobs are not guaranteed while it sleeps.

## 4. Deploy the frontend to Vercel

Import the same GitHub repository into Vercel.

```text
Framework: Vite
Build command: npm run build
Output directory: dist
```

Add `VITE_API_BASE_URL=https://YOUR_RENDER_SERVICE.onrender.com` plus the Firebase browser variables listed above. Deploy, then copy the exact Vercel URL.

Complete the connection loop:

1. Put the exact Vercel origin in Render's `FRONTEND_ORIGINS` and redeploy Render.
2. Add the Vercel domain to Firebase Authentication's authorized domains.
3. If using push, confirm `public/firebase-messaging-sw.js` contains the same Firebase web-app configuration, commit it, and redeploy Vercel.

## 5. Production smoke test

Check all of the following before inviting users:

- `https://YOUR_RENDER_SERVICE.onrender.com/api/health` returns a healthy JSON response.
- Google registration and login work from the Vercel domain.
- Username/password registration displays and downloads eight recovery codes.
- A username/password account can sign in and recover access with a recovery code.
- Codeforces profile validation rejects a nonexistent handle.
- Codeforces ownership verification can resume a long history import without duplicating XP or solves.
- Add, edit, and delete one practice log; confirm dashboard totals remain correct.
- Light and dark mode are readable on a real phone and desktop.
- Account deletion reports failures instead of silently signing out.
- GitHub Actions passes the Firestore emulator rules and defect suites.

Username/password accounts do not receive recovery OTPs by email or SMS because no email or phone number is attached. Their recovery method is the one-time recovery-code set. Google accounts use Google's own account recovery.

