import { initializeApp, getApps, getApp, cert, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getMessaging, type Messaging } from 'firebase-admin/messaging';
import type { Request } from 'express';
import fs from 'fs';
import path from 'path';
import { MongoDocumentStore } from './mongoDocumentStore';

let isConfigured = false;
let serviceAccountKeyObj: any = null;

// Load firebase-applet-config.json for project & database IDs
let appletConfig: any = {};
try {
  const configPath = path.resolve('firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    appletConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
  }
} catch (e) {
  console.warn("Could not read firebase-applet-config.json:", e);
}

const projectId = process.env.FIREBASE_PROJECT_ID || appletConfig.projectId || 'cp-pulse-local';
const firestoreDatabaseId = process.env.FIRESTORE_DATABASE_ID || appletConfig.firestoreDatabaseId || '(default)';

// Check for service account key in environment
if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
  try {
    serviceAccountKeyObj = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY);
  } catch (e) {
    console.warn("Invalid JSON in FIREBASE_SERVICE_ACCOUNT_KEY environment variable.");
  }
} else if (process.env.GOOGLE_APPLICATION_CREDENTIALS && fs.existsSync(process.env.GOOGLE_APPLICATION_CREDENTIALS)) {
  try {
    serviceAccountKeyObj = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, 'utf-8'));
  } catch (e) {
    console.warn("Could not load GOOGLE_APPLICATION_CREDENTIALS file.");
  }
}

// Initialize Admin App
let app: App;
try {
  if (getApps().length === 0) {
    if (serviceAccountKeyObj) {
      app = initializeApp({
        credential: cert(serviceAccountKeyObj),
        projectId
      });
      isConfigured = true;
    } else {
      // Default initialization (ADC or container default)
      app = initializeApp({
        projectId
      });
      // Will work for ID token verification; custom token minting needs service account
      isConfigured = false;
    }
  } else {
    app = getApp();
    isConfigured = !!serviceAccountKeyObj;
  }
} catch (err) {
  console.warn("Firebase Admin initialize warning:", err);
  app = getApps().length > 0 ? getApp() : initializeApp({ projectId });
}

export const adminApp: App = app;
export const adminAuth: Auth = getAuth(adminApp);
export const firestoreDb: Firestore = firestoreDatabaseId && firestoreDatabaseId !== '(default)'
  ? getFirestore(adminApp, firestoreDatabaseId)
  : getFirestore(adminApp);
try {
  firestoreDb.settings({ ignoreUndefinedProperties: true });
} catch (e) {
  // In case settings were already applied
}
const useMongo = process.env.CP_PULSE_DATABASE === 'mongodb';
const mongoUri = process.env.MONGODB_URI;
const mongoDatabase = process.env.MONGODB_DATABASE;
if (useMongo && (!mongoUri || !mongoDatabase)) {
  throw new Error('MongoDB requires MONGODB_URI and MONGODB_DATABASE');
}
export const mongoDb = useMongo ? new MongoDocumentStore(mongoUri!, mongoDatabase!) : null;

// The Mongo-backed store implements the Firestore methods used by the existing services.
export const adminDb = mongoDb ? mongoDb as unknown as Firestore : firestoreDb;

export const adminMessaging: Messaging = getMessaging(adminApp);

export function isServiceAccountConfigured(): boolean {
  return isConfigured || !!serviceAccountKeyObj;
}

export function getFirebaseAdminConfigInfo() {
  const vapidKey = process.env.VITE_FIREBASE_VAPID_KEY || process.env.FIREBASE_VAPID_KEY || '';
  const hasServiceAccount = isServiceAccountConfigured();
  return {
    projectId,
    firestoreDatabaseId,
    databaseProvider: useMongo ? 'mongodb' : 'firestore',
    serviceAccountConfigured: hasServiceAccount,
    fcmConfigured: hasServiceAccount && !!vapidKey,
    vapidKeyConfigured: !!vapidKey,
    vapidPublicKey: vapidKey
  };
}

/**
 * Verifies Bearer ID token from request header
 */
export async function authenticateRequest(req: Request, reportStorageError = false): Promise<{ uid: string; email?: string } | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }

  const token = authHeader.split('Bearer ')[1]?.trim();
  if (!token) return null;

  // Integration tests exercise the real HTTP handlers against the local
  // Firestore emulator. This bypass is impossible unless both explicit test
  // mode and an emulator host are configured.
  if (
    process.env.CP_PULSE_TEST_MODE === '1' &&
    !!process.env.FIRESTORE_EMULATOR_HOST &&
    token.startsWith('custom_test_token_')
  ) {
    const uid = token.slice('custom_test_token_'.length).trim();
    return uid ? { uid } : null;
  }

  const decoded = await adminAuth.verifyIdToken(token, true).catch(() => null);
  if (!decoded) return null;
  try {
    const userDoc = await adminDb.collection('users').doc(decoded.uid).get();
    const sessionsRevokedAt = userDoc.data()?.sessionsRevokedAt;
    if (sessionsRevokedAt && (decoded.auth_time || 0) * 1000 < sessionsRevokedAt) return null;
  } catch (error) {
    if (reportStorageError) throw error;
    return null;
  }
  return { uid: decoded.uid, email: decoded.email };
}
