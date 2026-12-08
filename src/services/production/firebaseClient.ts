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

const VALID_AUTH_DOMAIN_REGEX =
  /^(?:localhost|[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+)$/;

export function validateFirebaseAuthDomain(rawAuthDomain: string): string {
  const normalized = rawAuthDomain.trim().toLowerCase();
  if (
    !normalized ||
    normalized.includes('://') ||
    normalized.includes('/') ||
    normalized.includes('?') ||
    normalized.includes('#') ||
    normalized.includes(':') ||
    /\s/.test(normalized) ||
    !VALID_AUTH_DOMAIN_REGEX.test(normalized)
  ) {
    throw new Error(
      'Cấu hình VITE_FIREBASE_AUTH_DOMAIN không hợp lệ (chỉ nhập tên miền thuần như quiz.tdy.io.vn hoặc <project>.firebaseapp.com, không gồm https:// hoặc dấu /).',
    );
  }
  return normalized;
}

export function resolveFirebaseClientConfig(
  envOverride?: Record<string, string | undefined>,
): FirebaseClientConfig {
  const metaEnv = envOverride ?? readViteFirebaseEnv();

  const apiKey = (metaEnv.VITE_FIREBASE_API_KEY ?? '').trim();
  const rawAuthDomain = (metaEnv.VITE_FIREBASE_AUTH_DOMAIN ?? '').trim();
  const projectId = (metaEnv.VITE_FIREBASE_PROJECT_ID ?? '').trim();
  const storageBucket = (metaEnv.VITE_FIREBASE_STORAGE_BUCKET ?? '').trim();
  const messagingSenderId = (metaEnv.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '').trim();
  const appId = (metaEnv.VITE_FIREBASE_APP_ID ?? '').trim();

  if (!apiKey || !rawAuthDomain || !projectId || !appId) {
    throw new Error(
      'Thiếu cấu hình Firebase Web App (VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_APP_ID).',
    );
  }

  const authDomain = validateFirebaseAuthDomain(rawAuthDomain);

  return {
    apiKey,
    authDomain,
    projectId,
    ...(storageBucket ? { storageBucket } : {}),
    ...(messagingSenderId ? { messagingSenderId } : {}),
    appId,
  };
}

export function isSameOriginAuthDomain(
  authDomainOverride?: string,
  currentHostnameOverride?: string,
): boolean {
  let authDomain = authDomainOverride?.trim().toLowerCase() ?? '';
  if (!authDomain) {
    try {
      authDomain = resolveFirebaseClientConfig().authDomain.trim().toLowerCase();
    } catch {
      return false;
    }
  }

  const currentHostname = (
    currentHostnameOverride ??
    (typeof window !== 'undefined' && window.location
      ? window.location.hostname
      : '')
  )
    .trim()
    .toLowerCase();

  return Boolean(authDomain && currentHostname && authDomain === currentHostname);
}

export function isStandalonePwaDisplayMode(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const matchesStandaloneMedia =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = Boolean(
    (window.navigator as { standalone?: boolean } | undefined)?.standalone,
  );
  return matchesStandaloneMedia || iosStandalone;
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
