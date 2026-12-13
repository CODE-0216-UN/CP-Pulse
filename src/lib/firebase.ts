import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getMessaging, getToken, isSupported } from 'firebase/messaging';
import firebaseConfig from '../../firebase-applet-config.json';

const viteEnv = (import.meta as any).env || {};
const resolvedFirebaseConfig = {
  ...firebaseConfig,
  apiKey: viteEnv.VITE_FIREBASE_API_KEY || firebaseConfig.apiKey,
  authDomain: viteEnv.VITE_FIREBASE_AUTH_DOMAIN || firebaseConfig.authDomain,
  projectId: viteEnv.VITE_FIREBASE_PROJECT_ID || firebaseConfig.projectId,
  storageBucket: viteEnv.VITE_FIREBASE_STORAGE_BUCKET || firebaseConfig.storageBucket,
  messagingSenderId: viteEnv.VITE_FIREBASE_MESSAGING_SENDER_ID || firebaseConfig.messagingSenderId,
  appId: viteEnv.VITE_FIREBASE_APP_ID || firebaseConfig.appId,
  measurementId: viteEnv.VITE_FIREBASE_MEASUREMENT_ID || firebaseConfig.measurementId
};

const app = initializeApp(resolvedFirebaseConfig);

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export async function getFcmToken(customVapidKey?: string): Promise<string | null> {
  const supported = await isSupported().catch(() => false);
  if (!supported) return null;

  try {
    const vapidKey = customVapidKey || (import.meta as any).env?.VITE_FIREBASE_VAPID_KEY;
    if (!vapidKey) {
      return null;
    }

    const messaging = getMessaging(app);

    let swReg: ServiceWorkerRegistration | undefined;
    if ('serviceWorker' in navigator) {
      swReg = await navigator.serviceWorker.getRegistration('/firebase-messaging-sw.js');
      if (!swReg) {
        swReg = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
      }
    }

    const currentToken = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: swReg
    });

    return currentToken || null;
  } catch (err) {
    console.warn("Could not retrieve FCM registration token:", err);
    return null;
  }
}
