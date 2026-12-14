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

async function registerMessagingWorker(): Promise<ServiceWorkerRegistration> {
  const { apiKey, appId, messagingSenderId, projectId } = resolvedFirebaseConfig;
  const config = new URLSearchParams({ apiKey, appId, messagingSenderId, projectId });
  const registration = await navigator.serviceWorker.register(
    `/firebase-messaging-sw.js?${config}`,
    { scope: '/firebase-cloud-messaging-push-scope/' }
  );

  if (registration.active) return registration;

  const worker = registration.installing ?? registration.waiting;
  if (!worker) throw new Error('Firebase messaging worker did not start.');

  await new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      worker.removeEventListener('statechange', onStateChange);
      reject(new Error('Firebase messaging worker timed out.'));
    }, 15000);

    const onStateChange = () => {
      if (worker.state !== 'activated' && worker.state !== 'redundant') return;

      window.clearTimeout(timeout);
      worker.removeEventListener('statechange', onStateChange);
      if (worker.state === 'activated') resolve();
      else reject(new Error('Firebase messaging worker failed to activate.'));
    };

    worker.addEventListener('statechange', onStateChange);
    onStateChange();
  });

  return registration;
}

export async function getFcmToken(customVapidKey?: string): Promise<string | null> {
  if (!await isSupported().catch(() => false)) return null;

  const vapidKey = customVapidKey || viteEnv.VITE_FIREBASE_VAPID_KEY;
  if (!vapidKey) return null;

  try {
    const serviceWorkerRegistration = await registerMessagingWorker();
    return await getToken(getMessaging(app), { vapidKey, serviceWorkerRegistration }) || null;
  } catch (err) {
    console.warn('Could not retrieve FCM registration token:', err);
    return null;
  }
}
