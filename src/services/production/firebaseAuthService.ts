import {
  getRedirectResult,
  onAuthStateChanged,
  onIdTokenChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import type {
  AppUser,
  AuthResolutionStatus,
  AuthSession,
} from '../../types/domain';
import type { IAuthService } from '../interfaces/authService';
import { ApiClient, ApiClientError } from './apiClient';
import {
  createGoogleAuthProvider,
  getFirebaseAuth,
  isSameOriginAuthDomain,
  isStandalonePwaDisplayMode,
  shouldPreferRedirectAuth,
} from './firebaseClient';

export interface FirebaseAuthUserLike {
  uid: string;
  email: string | null;
  displayName: string | null;
  getIdToken(forceRefresh?: boolean): Promise<string>;
}

export interface FirebaseAuthAdapter {
  getCurrentUser(): Promise<FirebaseAuthUserLike | null>;
  getRedirectResult?(): Promise<FirebaseAuthUserLike | null>;
  onAuthStateChanged?(
    listener: (user: FirebaseAuthUserLike | null) => void,
  ): () => void;
  signInWithGooglePopup(): Promise<FirebaseAuthUserLike>;
  signInWithGoogleRedirect?(): Promise<void>;
  isSameOriginAuthDomain?(): boolean;
  isStandalonePwa?(): boolean;
  shouldPreferRedirectAuth?(): boolean;
  signOut(): Promise<void>;
}

export function mapFirebaseAuthError(err: unknown): {
  code: string;
  message: string;
} {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';

  switch (code) {
    case 'auth/popup-blocked':
      return {
        code,
        message:
          'Trình duyệt đã chặn cửa sổ đăng nhập Google. Vui lòng cho phép popup cho trang này rồi thử lại.',
      };
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
    case 'auth/redirect-cancelled-by-user':
      return {
        code,
        message: 'Bạn đã đóng cửa sổ đăng nhập Google trước khi hoàn tất.',
      };
    case 'auth/missing-initial-state':
    case 'auth/web-storage-unsupported':
    case 'auth/operation-not-supported-in-this-environment':
      return {
        code,
        message:
          'Phiên đăng nhập Google bị gián đoạn do trình duyệt chặn bộ nhớ phiên hoặc mở từ ứng dụng chat (Messenger/Zalo). Vui lòng mở trực tiếp trang này bằng Safari (iPhone) hoặc Chrome (Android), tắt chế độ ẩn danh rồi thử lại.',
      };
    case 'auth/unauthorized-domain':
      return {
        code,
        message:
          'Tên miền hiện tại chưa được cấp phép trong cấu hình Firebase Authentication (Authorized domains).',
      };
    case 'auth/network-request-failed':
      return {
        code,
        message:
          'Không thể kết nối tới máy chủ xác thực Google. Vui lòng kiểm tra kết nối mạng và thử lại.',
      };
    case 'auth/too-many-requests':
      return {
        code,
        message:
          'Bạn đã thử đăng nhập quá nhiều lần liên tiếp. Vui lòng chờ ít phút rồi thử lại.',
      };
    case 'auth/user-disabled':
      return {
        code,
        message: 'Tài khoản Google này hiện đang bị vô hiệu hóa.',
      };
    default:
      if (code.startsWith('auth/')) {
        return {
          code,
          message:
            'Không thể hoàn tất đăng nhập Google. Vui lòng thử lại hoặc tải lại trang.',
        };
      }
      return {
        code: code || 'unknown',
        message:
          err instanceof Error && err.message
            ? err.message
            : 'Không thể đăng nhập bằng Google. Vui lòng thử lại.',
      };
  }
}

function logFirebaseAuthErrorSafely(context: string, code: string): void {
  // Never log raw Error objects, customData, tokens, emails, or OAuth query strings.
  const safeCode = /^[a-z0-9/_-]+$/i.test(code) ? code : 'unknown';
  console.warn('[auth] Google sign-in error', { context, code: safeCode });
}

interface WorkerAuthInitializeResponse {
  ok: boolean;
  status: AuthResolutionStatus;
  email: string;
  tokenEmail?: string;
  storedProfileEmail?: string;
  emailMismatch?: boolean;
  user: AppUser | null;
}

interface WorkerSyncProfileResponse {
  ok: boolean;
  updated: boolean;
  synchronizedEmail: string;
  previousEmail: string;
  status: AuthResolutionStatus;
  user: AppUser | null;
}

function createDefaultFirebaseAuthAdapter(): FirebaseAuthAdapter {
  let initialUserPromise: Promise<User | null> | null = null;

  const waitForInitialUser = (): Promise<User | null> => {
    const auth = getFirebaseAuth();
    if (auth.currentUser) {
      return Promise.resolve(auth.currentUser);
    }
    if (!initialUserPromise) {
      initialUserPromise = new Promise<User | null>((resolve) => {
        const unsubscribe = onAuthStateChanged(
          auth,
          (user) => {
            unsubscribe();
            initialUserPromise = null;
            resolve(user);
          },
          () => {
            unsubscribe();
            initialUserPromise = null;
            resolve(auth.currentUser);
          },
        );
      });
    }
    return initialUserPromise;
  };

  return {
    async getCurrentUser() {
      return waitForInitialUser();
    },
    async getRedirectResult() {
      const auth = getFirebaseAuth();
      const cred = await getRedirectResult(auth);
      return cred?.user ?? null;
    },
    onAuthStateChanged(listener) {
      const auth = getFirebaseAuth();
      // onIdTokenChanged covers sign-in, sign-out (including cross-tab), user-switch, and token refreshes
      return onIdTokenChanged(
        auth,
        (user) => {
          listener(user);
        },
        () => {
          listener(auth.currentUser);
        },
      );
    },
    async signInWithGooglePopup() {
      const auth = getFirebaseAuth();
      const provider = createGoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      return cred.user;
    },
    async signInWithGoogleRedirect() {
      const auth = getFirebaseAuth();
      const provider = createGoogleAuthProvider();
      await signInWithRedirect(auth, provider);
    },
    isSameOriginAuthDomain() {
      return isSameOriginAuthDomain();
    },
    isStandalonePwa() {
      return isStandalonePwaDisplayMode();
    },
    shouldPreferRedirectAuth() {
      return shouldPreferRedirectAuth();
    },
    async signOut() {
      const auth = getFirebaseAuth();
      await firebaseSignOut(auth);
    },
  };
}

export class FirebaseAuthService implements IAuthService {
  private readonly adapter: FirebaseAuthAdapter;
  private readonly apiClient: ApiClient;
  private cachedSession: AuthSession | null = null;
  private cachedUid: string | null = null;
  private cachedTokenEmail: string | null = null;
  private latestFbUser: FirebaseAuthUserLike | null = null;
  private authGeneration = 0;
  private inFlightInit: {
    generation: number;
    uid: string;
    promise: Promise<AuthSession | null>;
  } | null = null;
  private readonly subscribers = new Set<
    (session: AuthSession | null) => void
  >();
  private unsubscribeAdapterAuth: (() => void) | null = null;
  private redirectResolutionPromise: Promise<FirebaseAuthUserLike | null> | null =
    null;
  private pendingAuthError: string | null = null;

  constructor(options?: {
    adapter?: FirebaseAuthAdapter;
    apiClient?: ApiClient;
  }) {
    this.adapter = options?.adapter ?? createDefaultFirebaseAuthAdapter();
    this.apiClient =
      options?.apiClient ??
      new ApiClient({
        getToken: async (forceRefresh = false) => {
          const expectedGen = this.authGeneration;
          const currentUser =
            this.latestFbUser ?? (await this.adapter.getCurrentUser());
          if (!currentUser || expectedGen !== this.authGeneration) {
            return null;
          }
          const token = await currentUser.getIdToken(forceRefresh);
          if (expectedGen !== this.authGeneration) {
            return null;
          }
          return token;
        },
      });
  }

  public getApiClient(): ApiClient {
    return this.apiClient;
  }

  private notifySubscribers(session: AuthSession | null): void {
    for (const listener of this.subscribers) {
      try {
        listener(session);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  private clearCachedSessionAndBumpGeneration(): void {
    this.authGeneration += 1;
    this.cachedSession = null;
    this.cachedUid = null;
    this.cachedTokenEmail = null;
    this.inFlightInit = null;
  }

  private ensureAdapterSubscription(): void {
    if (this.unsubscribeAdapterAuth || !this.adapter.onAuthStateChanged) {
      return;
    }

    this.unsubscribeAdapterAuth = this.adapter.onAuthStateChanged((fbUser) => {
      void this.handleExternalAuthStateChange(fbUser);
    });
  }

  private maybeTeardownAdapterSubscription(): void {
    if (this.subscribers.size === 0 && this.unsubscribeAdapterAuth) {
      this.unsubscribeAdapterAuth();
      this.unsubscribeAdapterAuth = null;
    }
  }

  private async handleExternalAuthStateChange(
    fbUser: FirebaseAuthUserLike | null,
  ): Promise<void> {
    this.latestFbUser = fbUser;

    if (!fbUser) {
      const hadSessionOrUid =
        this.cachedSession !== null || this.cachedUid !== null;
      this.clearCachedSessionAndBumpGeneration();
      if (hadSessionOrUid) {
        this.notifySubscribers(null);
      } else {
        this.notifySubscribers(null);
      }
      return;
    }

    const normalizedFbEmail = (fbUser.email ?? '').trim().toLowerCase();
    const isSameIdentity =
      this.cachedSession !== null &&
      this.cachedUid === fbUser.uid &&
      this.cachedTokenEmail === normalizedFbEmail;

    if (isSameIdentity) {
      // Token refresh for the same verified user: keep existing session while getToken() reads fresh ID token
      return;
    }

    // If initialization for this exact UID is already in flight, await it instead of bumping generation and cancelling it
    if (this.inFlightInit && this.inFlightInit.uid === fbUser.uid) {
      try {
        const session = await this.inFlightInit.promise;
        this.notifySubscribers(session);
      } catch {
        this.notifySubscribers(null);
      }
      return;
    }

    // Account switched or signed in cleanly in this or another tab
    this.clearCachedSessionAndBumpGeneration();
    this.notifySubscribers(null);
    try {
      const session = await this.initializeFromCurrentUser(
        fbUser,
        this.authGeneration,
      );
      this.notifySubscribers(session);
    } catch {
      this.notifySubscribers(null);
    }
  }

  private async initializeFromCurrentUser(
    fbUser: FirebaseAuthUserLike | null,
    expectedGeneration = this.authGeneration,
  ): Promise<AuthSession | null> {
    if (!fbUser) {
      if (expectedGeneration === this.authGeneration) {
        this.cachedSession = null;
        this.cachedUid = null;
        this.cachedTokenEmail = null;
      }
      return null;
    }

    this.latestFbUser = fbUser;

    if (
      this.inFlightInit &&
      this.inFlightInit.generation === expectedGeneration &&
      this.inFlightInit.uid === fbUser.uid
    ) {
      return this.inFlightInit.promise;
    }

    const promise = (async (): Promise<AuthSession | null> => {
      const res = await this.apiClient.post<WorkerAuthInitializeResponse>(
        '/api/auth/initialize',
        {
          displayName: fbUser.displayName ?? undefined,
        },
      );

      // Guard against stale async initialization completing after sign-out or user switch
      if (expectedGeneration !== this.authGeneration) {
        return null;
      }

      const session: AuthSession = {
        email: res.email,
        status: res.status,
        user: res.user,
        signedInAt: new Date().toISOString(),
        ...(res.tokenEmail ? { tokenEmail: res.tokenEmail } : {}),
        ...(res.emailMismatch ? { emailMismatch: true } : {}),
      };

      this.cachedSession = session;
      this.cachedUid = fbUser.uid;
      this.cachedTokenEmail = (
        res.tokenEmail ??
        fbUser.email ??
        ''
      )
        .trim()
        .toLowerCase();
      return session;
    })().finally(() => {
      if (this.inFlightInit?.promise === promise) {
        this.inFlightInit = null;
      }
    });

    this.inFlightInit = {
      generation: expectedGeneration,
      uid: fbUser.uid,
      promise,
    };

    return promise;
  }

  public subscribeAuthState(
    onChange: (session: AuthSession | null) => void,
  ): () => void {
    this.subscribers.add(onChange);
    this.ensureAdapterSubscription();
    return () => {
      this.subscribers.delete(onChange);
      this.maybeTeardownAdapterSubscription();
    };
  }

  private resolveInitialRedirectOnce(): Promise<FirebaseAuthUserLike | null> {
    if (!this.adapter.getRedirectResult) {
      return Promise.resolve(null);
    }
    if (!this.redirectResolutionPromise) {
      this.redirectResolutionPromise = this.adapter
        .getRedirectResult()
        .then((user) => user ?? null)
        .catch((err) => {
          const mapped = mapFirebaseAuthError(err);
          logFirebaseAuthErrorSafely('getRedirectResult', mapped.code);
          this.pendingAuthError = mapped.message;
          return null;
        });
    }
    return this.redirectResolutionPromise;
  }

  public consumeAuthError(): string | null {
    const message = this.pendingAuthError;
    this.pendingAuthError = null;
    return message;
  }

  public async getCurrentSession(): Promise<AuthSession | null> {
    if (this.cachedSession) {
      return this.cachedSession;
    }
    if (this.inFlightInit) {
      return this.inFlightInit.promise;
    }
    const capturedGen = this.authGeneration;
    const redirectUser = await this.resolveInitialRedirectOnce();
    if (capturedGen !== this.authGeneration) {
      return null;
    }
    const fbUser = redirectUser ?? (await this.adapter.getCurrentUser());
    const postAwaitCached = this.cachedSession as AuthSession | null;
    if (postAwaitCached) {
      return postAwaitCached;
    }
    const postAwaitInFlight = this.inFlightInit as {
      generation: number;
      uid: string;
      promise: Promise<AuthSession | null>;
    } | null;
    if (postAwaitInFlight && fbUser && postAwaitInFlight.uid === fbUser.uid) {
      return postAwaitInFlight.promise;
    }
    if (capturedGen !== this.authGeneration) {
      return null;
    }
    return this.initializeFromCurrentUser(fbUser, capturedGen);
  }

  public async getCurrentUser(): Promise<AppUser | null> {
    const session = await this.getCurrentSession();
    return session?.user ?? null;
  }

  public async signInDemo(_email: string): Promise<AuthSession> {
    throw new Error(
      'Đăng nhập mô phỏng không khả dụng ở chế độ Production. Vui lòng dùng Google Sign-In.',
    );
  }

  public async signInWithGoogle(): Promise<AuthSession | null> {
    this.pendingAuthError = null;

    const canUseSameOriginRedirect =
      Boolean(this.adapter.signInWithGoogleRedirect) &&
      Boolean(this.adapter.isSameOriginAuthDomain?.());
    const preferRedirect = Boolean(
      this.adapter.shouldPreferRedirectAuth?.() ??
        this.adapter.isStandalonePwa?.(),
    );

    // On iOS/mobile browsers and standalone PWA mode with same-origin /__/auth/* proxy active,
    // full-page redirect keeps OAuth inside a single tab and storage partition instead of
    // breaking out into a popup/new tab that loses sessionStorage or window.opener.
    if (canUseSameOriginRedirect && preferRedirect) {
      try {
        await this.adapter.signInWithGoogleRedirect!();
        return null;
      } catch (err) {
        const mapped = mapFirebaseAuthError(err);
        logFirebaseAuthErrorSafely('signInWithRedirect', mapped.code);
        throw new Error(mapped.message);
      }
    }

    let fbUser: FirebaseAuthUserLike;
    try {
      fbUser = await this.adapter.signInWithGooglePopup();
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      const shouldFallbackToRedirect =
        canUseSameOriginRedirect &&
        (mapped.code === 'auth/popup-blocked' ||
          mapped.code === 'auth/operation-not-supported-in-this-environment');

      if (shouldFallbackToRedirect) {
        try {
          await this.adapter.signInWithGoogleRedirect!();
          return null;
        } catch (redirectErr) {
          const redirectMapped = mapFirebaseAuthError(redirectErr);
          logFirebaseAuthErrorSafely(
            'signInWithRedirectFallback',
            redirectMapped.code,
          );
          throw new Error(redirectMapped.message);
        }
      }

      logFirebaseAuthErrorSafely('signInWithPopup', mapped.code);
      throw new Error(mapped.message);
    }

    this.clearCachedSessionAndBumpGeneration();
    this.latestFbUser = fbUser;
    const session = await this.initializeFromCurrentUser(
      fbUser,
      this.authGeneration,
    );
    if (!session) {
      throw new Error(
        'Không thể khởi tạo phiên làm việc sau khi đăng nhập Google.',
      );
    }
    this.notifySubscribers(session);
    return session;
  }

  public async bootstrapOwner(): Promise<AuthSession> {
    const fbUser = this.latestFbUser ?? (await this.adapter.getCurrentUser());
    if (!fbUser) {
      throw new Error('Vui lòng đăng nhập Google trước khi khởi tạo Owner.');
    }

    try {
      await this.apiClient.post<{ ok: boolean; status: string }>(
        '/api/auth/bootstrap-owner',
        {
          confirmBootstrap: true,
          displayName: fbUser.displayName ?? undefined,
        },
      );
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        let bootstrapStatus = '';
        try {
          const parsed = JSON.parse(err.message) as { status?: string };
          bootstrapStatus = parsed.status ?? '';
        } catch {
          bootstrapStatus = '';
        }

        switch (bootstrapStatus) {
          case 'already_bootstrapped':
            throw new Error(
              'Hệ thống đã có tài khoản Owner trước đó. Vui lòng tải lại phiên làm việc.',
            );
          case 'email_mismatch':
            throw new Error(
              'Email tài khoản Google hiện tại không khớp với cấu hình INITIAL_OWNER_EMAIL.',
            );
          case 'account_blocked':
            throw new Error(
              'Tài khoản này đang ở trạng thái bị khóa nên không thể khởi tạo Owner.',
            );
          case 'identity_conflict':
            throw new Error(
              'Phát hiện xung đột định danh Firebase UID với hồ sơ Owner hiện có.',
            );
          case 'not_eligible':
            throw new Error(
              'Hệ thống chưa cấu hình hoặc tài khoản không đủ điều kiện khởi tạo Owner.',
            );
          default:
            throw new Error(
              'Không thể khởi tạo Owner do xung đột trạng thái hệ thống (409).',
            );
        }
      }
      throw err;
    }

    this.clearCachedSessionAndBumpGeneration();
    this.latestFbUser = fbUser;
    const refreshed = await this.initializeFromCurrentUser(
      fbUser,
      this.authGeneration,
    );
    if (!refreshed) {
      throw new Error('Không thể tải lại phiên Owner sau khi khởi tạo.');
    }
    this.notifySubscribers(refreshed);
    return refreshed;
  }

  public async syncProfileEmail(): Promise<AuthSession | null> {
    const fbUser = this.latestFbUser ?? (await this.adapter.getCurrentUser());
    if (!fbUser) {
      this.clearCachedSessionAndBumpGeneration();
      this.notifySubscribers(null);
      return null;
    }

    const capturedGen = this.authGeneration;
    const res = await this.apiClient.post<WorkerSyncProfileResponse>(
      '/api/auth/sync-profile',
      {},
    );

    if (capturedGen !== this.authGeneration) {
      return null;
    }

    const session: AuthSession = {
      email: res.synchronizedEmail,
      status: res.status,
      user: res.user,
      signedInAt: new Date().toISOString(),
      tokenEmail: res.synchronizedEmail,
      emailMismatch: false,
    };

    this.cachedSession = session;
    this.cachedUid = fbUser.uid;
    this.cachedTokenEmail = res.synchronizedEmail.trim().toLowerCase();
    this.notifySubscribers(session);
    return session;
  }

  public async refreshSession(): Promise<AuthSession | null> {
    this.clearCachedSessionAndBumpGeneration();
    const capturedGen = this.authGeneration;
    const fbUser = await this.adapter.getCurrentUser();
    if (capturedGen !== this.authGeneration) {
      return null;
    }
    const next = await this.initializeFromCurrentUser(fbUser, capturedGen);
    this.notifySubscribers(next);
    return next;
  }

  public async signOut(): Promise<void> {
    this.clearCachedSessionAndBumpGeneration();
    this.latestFbUser = null;
    this.notifySubscribers(null);
    await this.adapter.signOut();
  }
}
