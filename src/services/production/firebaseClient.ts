import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';

export interface FirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
}

function readViteFirebaseEnv(): Record<string, string | undefined> {
  if (typeof import.meta === 'undefined') {
    return {};
  }
  const env = (import.meta as { env?: Record<string, unknown> }).env;
  if (!env || typeof env !== 'object') {
    return {};
  }
  return {
    VITE_FIREBASE_API_KEY:
      typeof env.VITE_FIREBASE_API_KEY === 'string' ? env.VITE_FIREBASE_API_KEY : undefined,
    VITE_FIREBASE_AUTH_DOMAIN:
      typeof env.VITE_FIREBASE_AUTH_DOMAIN === 'string' ? env.VITE_FIREBASE_AUTH_DOMAIN : undefined,
    VITE_FIREBASE_PROJECT_ID:
      typeof env.VITE_FIREBASE_PROJECT_ID === 'string' ? env.VITE_FIREBASE_PROJECT_ID : undefined,
    VITE_FIREBASE_STORAGE_BUCKET:
      typeof env.VITE_FIREBASE_STORAGE_BUCKET === 'string'
        ? env.VITE_FIREBASE_STORAGE_BUCKET
        : undefined,
    VITE_FIREBASE_MESSAGING_SENDER_ID:
      typeof env.VITE_FIREBASE_MESSAGING_SENDER_ID === 'string'
        ? env.VITE_FIREBASE_MESSAGING_SENDER_ID
        : undefined,
    VITE_FIREBASE_APP_ID:
      typeof env.VITE_FIREBASE_APP_ID === 'string' ? env.VITE_FIREBASE_APP_ID : undefined,
  };
}

export function resolveFirebaseClientConfig(
  envOverride?: Record<string, string | undefined>,
): FirebaseClientConfig {
  const metaEnv = envOverride ?? readViteFirebaseEnv();

  const apiKey = (metaEnv.VITE_FIREBASE_API_KEY ?? '').trim();
  const authDomain = (metaEnv.VITE_FIREBASE_AUTH_DOMAIN ?? '').trim();
  const projectId = (metaEnv.VITE_FIREBASE_PROJECT_ID ?? '').trim();
  const storageBucket = (metaEnv.VITE_FIREBASE_STORAGE_BUCKET ?? '').trim();
  const messagingSenderId = (metaEnv.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '').trim();
  const appId = (metaEnv.VITE_FIREBASE_APP_ID ?? '').trim();

  if (!apiKey || !authDomain || !projectId || !appId) {
    throw new Error(
      'Thiếu cấu hình Firebase Web App (VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_APP_ID).',
    );
  }

  return {
    apiKey,
    authDomain,
    projectId,
    ...(storageBucket ? { storageBucket } : {}),
    ...(messagingSenderId ? { messagingSenderId } : {}),
    appId,
  };
}

export function getFirebaseApp(): FirebaseApp {
  if (getApps().length > 0) {
    return getApp();
  }
  const config = resolveFirebaseClientConfig();
  return initializeApp(config);
}

export function getFirebaseAuth(): Auth {
  return getAuth(getFirebaseApp());
}

export function createGoogleAuthProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({
    prompt: 'select_account',
  });
  return provider;
}
