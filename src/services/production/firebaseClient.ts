import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import firebaseAppletConfig from '../../../firebase-applet-config.json';

export interface FirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
}

export function resolveFirebaseClientConfig(
  envOverride?: Record<string, string | undefined>,
): FirebaseClientConfig {
  const hasExplicitOverride = envOverride !== undefined;
  const metaEnv =
    envOverride ??
    (typeof import.meta !== 'undefined' &&
    typeof (import.meta as { env?: Record<string, string | undefined> }).env !==
      'undefined'
      ? (import.meta as { env: Record<string, string | undefined> }).env
      : {});

  const fallback = hasExplicitOverride
    ? undefined
    : (firebaseAppletConfig as Partial<FirebaseClientConfig>);

  const apiKey = (metaEnv.VITE_FIREBASE_API_KEY ?? fallback?.apiKey ?? '').trim();
  const authDomain = (
    metaEnv.VITE_FIREBASE_AUTH_DOMAIN ??
    fallback?.authDomain ??
    ''
  ).trim();
  const projectId = (
    metaEnv.VITE_FIREBASE_PROJECT_ID ??
    fallback?.projectId ??
    ''
  ).trim();
  const storageBucket = (
    metaEnv.VITE_FIREBASE_STORAGE_BUCKET ??
    fallback?.storageBucket ??
    ''
  ).trim();
  const messagingSenderId = (
    metaEnv.VITE_FIREBASE_MESSAGING_SENDER_ID ??
    fallback?.messagingSenderId ??
    ''
  ).trim();
  const appId = (metaEnv.VITE_FIREBASE_APP_ID ?? fallback?.appId ?? '').trim();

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
