import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  REQUIRED_RUN_WORKER_FIRST_PATHS,
  stripJsonComments,
  type WranglerConfigShape,
} from '../../scripts/verifyDeploymentConfig';
import { ApiClient } from '../../src/services/production/apiClient';
import {
  FirebaseAuthService,
  mapFirebaseAuthError,
  type FirebaseAuthUserLike,
} from '../../src/services/production/firebaseAuthService';
import {
  createGoogleAuthProvider,
  detectInAppBrowser,
  isSameOriginAuthDomain,
  resolveFirebaseClientConfig,
  shouldPreferRedirectAuth,
  validateFirebaseAuthDomain,
} from '../../src/services/production/firebaseClient';
import {
  buildUpstreamFirebaseAuthUrl,
  isFirebaseAuthHelperPath,
  isValidFirebaseProjectId,
  proxyFirebaseAuthRequest,
} from '../../worker/auth/firebaseAuthProxy';
import { handleWorkerRequest } from '../../worker/index';

test('validateFirebaseAuthDomain & resolveFirebaseClientConfig accept bare hostnames and reject malformed URLs', () => {
  assert.equal(
    validateFirebaseAuthDomain('  Quiz.TDY.io.vn  '),
    'quiz.tdy.io.vn',
  );
  assert.equal(
    validateFirebaseAuthDomain('tdyquiz.firebaseapp.com'),
    'tdyquiz.firebaseapp.com',
  );
  assert.equal(validateFirebaseAuthDomain('localhost'), 'localhost');

  const invalidDomains = [
    '',
    'https://quiz.tdy.io.vn',
    'http://tdyquiz.firebaseapp.com',
    'quiz.tdy.io.vn/',
    'quiz.tdy.io.vn/__/auth/handler',
    'quiz.tdy.io.vn?foo=bar',
    'quiz.tdy.io.vn#hash',
    'quiz.tdy.io.vn:443',
    'quiz tdy.io.vn',
    '-bad.firebaseapp.com',
  ];

  for (const bad of invalidDomains) {
    assert.throws(
      () => validateFirebaseAuthDomain(bad),
      /VITE_FIREBASE_AUTH_DOMAIN không hợp lệ/,
      `Expected malformed authDomain "${bad}" to be rejected`,
    );
  }

  assert.throws(
    () =>
      resolveFirebaseClientConfig({
        VITE_FIREBASE_API_KEY: 'test-key-value',
        VITE_FIREBASE_AUTH_DOMAIN: 'https://quiz.tdy.io.vn/',
        VITE_FIREBASE_PROJECT_ID: 'tdyquiz',
        VITE_FIREBASE_APP_ID: '1:123456:web:abc',
      }),
    /VITE_FIREBASE_AUTH_DOMAIN không hợp lệ/,
  );

  assert.equal(isSameOriginAuthDomain('quiz.tdy.io.vn', 'quiz.tdy.io.vn'), true);
  assert.equal(
    isSameOriginAuthDomain('tdyquiz.firebaseapp.com', 'quiz.tdy.io.vn'),
    false,
  );
  assert.equal(isSameOriginAuthDomain('QUIZ.TDY.IO.VN', 'quiz.tdy.io.vn'), true);
});

test('createGoogleAuthProvider sets only prompt=select_account with no extra or duplicated OAuth parameters', () => {
  const provider = createGoogleAuthProvider();
  const customParams = provider.getCustomParameters();
  assert.deepEqual(customParams, { prompt: 'select_account' });
});

test('shouldPreferRedirectAuth returns true for iOS, iPadOS, Android mobile, and standalone PWA, and false for desktop browsers', () => {
  const iphoneSafariUa =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
  const ipadDesktopModeUa =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
  const androidChromeUa =
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
  const desktopChromeUa =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
  const desktopSafariUa =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';

  assert.equal(
    shouldPreferRedirectAuth({
      userAgentOverride: iphoneSafariUa,
      platformOverride: 'iPhone',
      maxTouchPointsOverride: 5,
      standaloneOverride: false,
    }),
    true,
  );
  assert.equal(
    shouldPreferRedirectAuth({
      userAgentOverride: ipadDesktopModeUa,
      platformOverride: 'MacIntel',
      maxTouchPointsOverride: 5,
      standaloneOverride: false,
    }),
    true,
  );
  assert.equal(
    shouldPreferRedirectAuth({
      userAgentOverride: androidChromeUa,
      platformOverride: 'Linux armv8l',
      maxTouchPointsOverride: 5,
      standaloneOverride: false,
    }),
    true,
  );
  assert.equal(
    shouldPreferRedirectAuth({
      userAgentOverride: desktopChromeUa,
      platformOverride: 'Win32',
      maxTouchPointsOverride: 0,
      standaloneOverride: false,
    }),
    false,
  );
  assert.equal(
    shouldPreferRedirectAuth({
      userAgentOverride: desktopSafariUa,
      platformOverride: 'MacIntel',
      maxTouchPointsOverride: 0,
      standaloneOverride: false,
    }),
    false,
  );
  assert.equal(
    shouldPreferRedirectAuth({
      userAgentOverride: desktopChromeUa,
      platformOverride: 'Win32',
      maxTouchPointsOverride: 0,
      standaloneOverride: true,
    }),
    true,
  );
});

test('detectInAppBrowser identifies Messenger, Zalo, Facebook, Instagram, and LINE while returning null for standard browsers', () => {
  assert.equal(
    detectInAppBrowser(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21F79 [FBAN/MessengerForiOS;FBAV/460.0.0]',
    ),
    'Messenger',
  );
  assert.equal(
    detectInAppBrowser(
      'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36 [FB_IAB/Orca-Android;FBAV/450.0.0]',
    ),
    'Messenger',
  );
  assert.equal(
    detectInAppBrowser(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Zalo/24.05.01',
    ),
    'Zalo',
  );
  assert.equal(
    detectInAppBrowser(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21F79 [FBAN/FBIOS;FBAV/460.0.0]',
    ),
    'Facebook',
  );
  assert.equal(
    detectInAppBrowser(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21F79 Instagram 312.0.0.22.109',
    ),
    'Instagram',
  );
  assert.equal(
    detectInAppBrowser(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21F79 Safari Line/14.2.0',
    ),
    'LINE',
  );

  assert.equal(
    detectInAppBrowser(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    ),
    null,
  );
  assert.equal(
    detectInAppBrowser(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
    ),
    null,
  );
  assert.equal(
    detectInAppBrowser(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 OnlineReader/1.0 Chrome/126.0.0.0 Safari/537.36',
    ),
    null,
  );
});

test('isFirebaseAuthHelperPath & buildUpstreamFirebaseAuthUrl enforce strict path and projectId confinement', () => {
  assert.equal(isFirebaseAuthHelperPath('/__/auth/handler'), true);
  assert.equal(isFirebaseAuthHelperPath('/__/auth/handler.js'), true);
  assert.equal(isFirebaseAuthHelperPath('/__/auth/iframe'), true);
  assert.equal(isFirebaseAuthHelperPath('/__/firebase/init.json'), true);

  assert.equal(isFirebaseAuthHelperPath('/__/auth'), false);
  assert.equal(isFirebaseAuthHelperPath('/__/other/path'), false);
  assert.equal(isFirebaseAuthHelperPath('/api/health'), false);
  assert.equal(isFirebaseAuthHelperPath('/login'), false);

  assert.equal(isValidFirebaseProjectId('tdyquiz'), true);
  assert.equal(isValidFirebaseProjectId('tdyquiz-prod-1'), true);
  assert.equal(isValidFirebaseProjectId(''), false);
  assert.equal(isValidFirebaseProjectId('TDYQUIZ'), false);
  assert.equal(isValidFirebaseProjectId('tdyquiz.evil.com'), false);
  assert.equal(isValidFirebaseProjectId('<REPLACE_WITH_YOUR_FIREBASE_PROJECT_ID>'), false);

  const validUrl = buildUpstreamFirebaseAuthUrl(
    new URL(
      'https://quiz.tdy.io.vn/__/auth/handler?state=abc%2B123&code=xyz_987&authType=signInViaRedirect',
    ),
    'tdyquiz',
  );
  assert.ok(validUrl);
  assert.equal(
    validUrl.toString(),
    'https://tdyquiz.firebaseapp.com/__/auth/handler?state=abc%2B123&code=xyz_987&authType=signInViaRedirect',
  );

  // Encoded traversal attempts must be blocked
  assert.equal(
    buildUpstreamFirebaseAuthUrl(
      new URL('https://quiz.tdy.io.vn/__/auth/%2e%2e/secret'),
      'tdyquiz',
    ),
    null,
  );
  assert.equal(
    buildUpstreamFirebaseAuthUrl(
      new URL('https://quiz.tdy.io.vn/__/auth/handler'),
      'bad.project.id',
    ),
    null,
  );
});

test('proxyFirebaseAuthRequest transparently proxies /__/auth/* with query strings, methods, sanitized headers, manual redirects, and Set-Cookie preservation', async () => {
  const seenCalls: Array<{
    url: string;
    method: string;
    redirect: RequestRedirect | undefined;
    headers: Headers;
    bodyText: string;
  }> = [];

  const mockFetch: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    const headers = new Headers(init?.headers);
    let bodyText = '';
    if (init?.body) {
      bodyText = await new Response(init.body).text();
    }
    seenCalls.push({
      url,
      method: init?.method ?? 'GET',
      redirect: init?.redirect,
      headers,
      bodyText,
    });

    if (url.includes('/__/auth/iframe')) {
      const resHeaders = new Headers({
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'public, max-age=3600',
      });
      resHeaders.append('set-cookie', '__Host-auth=1; Path=/; Secure; HttpOnly');
      resHeaders.append('set-cookie', 'firebase_state=2; Path=/; Secure');
      return new Response('<html>iframe</html>', { status: 200, headers: resHeaders });
    }

    if (url.includes('action=google-redirect')) {
      return new Response(null, {
        status: 302,
        headers: {
          location:
            'https://accounts.google.com/o/oauth2/auth?client_id=123&redirect_uri=https%3A%2F%2Fquiz.tdy.io.vn%2F__%2Fauth%2Fhandler',
        },
      });
    }

    if (url.includes('action=self-redirect')) {
      return new Response(null, {
        status: 302,
        headers: {
          location: 'https://tdyquiz.firebaseapp.com/__/auth/handler?state=next',
        },
      });
    }

    return new Response(JSON.stringify({ ok: true, echoed: bodyText }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  // 1. GET /__/auth/iframe preserves query string, strips host/cf-*/x-forwarded-*, does NOT add X-Frame-Options: DENY
  const iframeReq = new Request(
    'https://quiz.tdy.io.vn/__/auth/iframe?apiKey=demo&appName=%5BDEFAULT%5D&v=13.4.0',
    {
      method: 'GET',
      headers: {
        host: 'quiz.tdy.io.vn',
        origin: 'https://quiz.tdy.io.vn',
        cookie: 'session_hint=ok',
        'cf-connecting-ip': '203.0.113.10',
        'cf-ray': 'abc123',
        'x-forwarded-host': 'evil.example',
        'x-forwarded-for': '198.51.100.5',
      },
    },
  );
  const iframeRes = await proxyFirebaseAuthRequest(iframeReq, {
    firebaseProjectId: 'tdyquiz',
    fetchImpl: mockFetch,
  });

  assert.equal(iframeRes.status, 200);
  assert.equal(await iframeRes.text(), '<html>iframe</html>');
  assert.equal(iframeRes.headers.get('x-frame-options'), null);
  assert.equal(seenCalls[0].redirect, 'manual');
  assert.equal(
    seenCalls[0].url,
    'https://tdyquiz.firebaseapp.com/__/auth/iframe?apiKey=demo&appName=%5BDEFAULT%5D&v=13.4.0',
  );
  assert.equal(seenCalls[0].headers.get('host'), null);
  assert.equal(seenCalls[0].headers.get('cf-connecting-ip'), null);
  assert.equal(seenCalls[0].headers.get('cf-ray'), null);
  assert.equal(seenCalls[0].headers.get('x-forwarded-host'), null);
  assert.equal(seenCalls[0].headers.get('x-forwarded-for'), null);
  assert.equal(seenCalls[0].headers.get('cookie'), 'session_hint=ok');
  assert.equal(seenCalls[0].headers.get('origin'), 'https://quiz.tdy.io.vn');
  const setCookies = (
    iframeRes.headers as Headers & { getSetCookie?: () => string[] }
  ).getSetCookie?.();
  if (setCookies) {
    assert.equal(setCookies.length, 2);
  }

  // 2. Upstream 302 to accounts.google.com is passed through unmodified (no manual 302 to firebaseapp.com)
  const googleRedirectRes = await proxyFirebaseAuthRequest(
    new Request('https://quiz.tdy.io.vn/__/auth/handler?action=google-redirect'),
    { firebaseProjectId: 'tdyquiz', fetchImpl: mockFetch },
  );
  assert.equal(googleRedirectRes.status, 302);
  assert.equal(
    googleRedirectRes.headers.get('location'),
    'https://accounts.google.com/o/oauth2/auth?client_id=123&redirect_uri=https%3A%2F%2Fquiz.tdy.io.vn%2F__%2Fauth%2Fhandler',
  );

  // 3. Upstream 302 back to <projectId>.firebaseapp.com/__/auth/* is rewritten to incoming origin
  const selfRedirectRes = await proxyFirebaseAuthRequest(
    new Request('https://quiz.tdy.io.vn/__/auth/handler?action=self-redirect'),
    { firebaseProjectId: 'tdyquiz', fetchImpl: mockFetch },
  );
  assert.equal(selfRedirectRes.status, 302);
  assert.equal(
    selfRedirectRes.headers.get('location'),
    'https://quiz.tdy.io.vn/__/auth/handler?state=next',
  );

  // 4. POST preserves method and body; unsupported DELETE returns 405
  const postRes = await proxyFirebaseAuthRequest(
    new Request('https://quiz.tdy.io.vn/__/auth/handler?mode=callback', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'state=st1&code=cd2',
    }),
    { firebaseProjectId: 'tdyquiz', fetchImpl: mockFetch },
  );
  assert.equal(postRes.status, 200);
  const postPayload = (await postRes.json()) as { echoed: string };
  assert.equal(postPayload.echoed, 'state=st1&code=cd2');

  const deleteRes = await proxyFirebaseAuthRequest(
    new Request('https://quiz.tdy.io.vn/__/auth/handler', { method: 'DELETE' }),
    { firebaseProjectId: 'tdyquiz', fetchImpl: mockFetch },
  );
  assert.equal(deleteRes.status, 405);
});

test('proxyFirebaseAuthRequest fails closed on missing projectId and logs safely without OAuth query params on upstream error', async () => {
  const missingProjectRes = await proxyFirebaseAuthRequest(
    new Request('https://quiz.tdy.io.vn/__/auth/handler?code=SECRET_OAUTH_CODE'),
    { firebaseProjectId: '' },
  );
  assert.equal(missingProjectRes.status, 500);

  const loggedArgs: unknown[][] = [];
  const originalConsoleError = console.error;
  console.error = (...args: unknown[]) => {
    loggedArgs.push(args);
  };
  try {
    const failedRes = await proxyFirebaseAuthRequest(
      new Request(
        'https://quiz.tdy.io.vn/__/auth/handler?code=SENSITIVE_CODE_123&state=SENSITIVE_STATE_456',
      ),
      {
        firebaseProjectId: 'tdyquiz',
        fetchImpl: async () => {
          throw new Error('Upstream failure for code=SENSITIVE_CODE_123');
        },
      },
    );
    assert.equal(failedRes.status, 502);
    const serializedLogs = JSON.stringify(loggedArgs);
    assert.equal(serializedLogs.includes('SENSITIVE_CODE_123'), false);
    assert.equal(serializedLogs.includes('SENSITIVE_STATE_456'), false);
    assert.equal(serializedLogs.includes('/__/auth/handler'), true);
  } finally {
    console.error = originalConsoleError;
  }
});

test('handleWorkerRequest keeps /api/* and SPA fallback unaffected while proxying /__/auth/* and /__/firebase/init.json', async () => {
  const assetPaths: string[] = [];
  const proxiedUrls: string[] = [];

  const env = {
    FIREBASE_PROJECT_ID: 'tdyquiz',
    ASSETS: {
      async fetch(req: Request) {
        assetPaths.push(new URL(req.url).pathname);
        return new Response('<html>SPA</html>', {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        });
      },
    },
  };

  const authProxyFetch: typeof fetch = async (input) => {
    proxiedUrls.push(String(input));
    return new Response(JSON.stringify({ projectId: 'tdyquiz' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  // 1. /api/health goes to API handler
  const healthRes = await handleWorkerRequest(
    new Request('https://quiz.tdy.io.vn/api/health'),
    env,
    { authProxyFetch },
  );
  assert.equal(healthRes.status, 200);
  assert.deepEqual(await healthRes.json(), { ok: true });
  assert.equal(healthRes.headers.get('x-frame-options'), 'DENY');

  // 2. /__/firebase/init.json and /__/auth/handler go to reverse proxy (not ASSETS)
  const initJsonRes = await handleWorkerRequest(
    new Request('https://quiz.tdy.io.vn/__/firebase/init.json'),
    env,
    { authProxyFetch },
  );
  assert.equal(initJsonRes.status, 200);
  const handlerRes = await handleWorkerRequest(
    new Request('https://quiz.tdy.io.vn/__/auth/handler?foo=bar'),
    env,
    { authProxyFetch },
  );
  assert.equal(handlerRes.status, 200);
  assert.deepEqual(proxiedUrls, [
    'https://tdyquiz.firebaseapp.com/__/firebase/init.json',
    'https://tdyquiz.firebaseapp.com/__/auth/handler?foo=bar',
  ]);
  assert.deepEqual(assetPaths, []);

  // 3. SPA routes still hit ASSETS fallback cleanly
  const spaRes = await handleWorkerRequest(
    new Request('https://quiz.tdy.io.vn/student/courses'),
    env,
    { authProxyFetch },
  );
  assert.equal(spaRes.status, 200);
  assert.equal(await spaRes.text(), '<html>SPA</html>');
  assert.deepEqual(assetPaths, ['/student/courses']);
});

test('FirebaseAuthService resolves getRedirectResult on startup, captures redirect errors safely, and gates redirect fallback to same-origin authDomain', async () => {
  const makeStudentUser = (uid: string, email: string): FirebaseAuthUserLike => ({
    uid,
    email,
    displayName: 'Sinh viên A',
    async getIdToken() {
      return `tok-${uid}`;
    },
  });

  const makeMockApiClient = (email: string) =>
    new ApiClient({
      getToken: async () => 'tok-redirect',
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            ok: true,
            status: 'active',
            email,
            tokenEmail: email,
            user: {
              id: 'u-redirect',
              email,
              displayName: 'Sinh viên A',
              role: 'student',
              accessStatus: 'active',
              classIds: ['cls-1'],
            },
          }),
          { status: 200 },
        ),
    });

  // 1. Successful getRedirectResult completes session initialization once
  let redirectResultCalls = 0;
  const redirectAuthService = new FirebaseAuthService({
    adapter: {
      async getCurrentUser() {
        return null;
      },
      async getRedirectResult() {
        redirectResultCalls += 1;
        return makeStudentUser('uid-redir', 'sv.redir@tdy.local');
      },
      async signInWithGooglePopup() {
        throw new Error('Popup should not be called in this subtest');
      },
      async signOut() {},
    },
    apiClient: makeMockApiClient('sv.redir@tdy.local'),
  });

  const restoredSession = await redirectAuthService.getCurrentSession();
  assert.equal(restoredSession?.status, 'active');
  assert.equal(restoredSession?.email, 'sv.redir@tdy.local');
  assert.equal(redirectResultCalls, 1);

  // 2. Failed getRedirectResult records mapped error via consumeAuthError() without crashing boot
  const originalConsoleWarn = console.warn;
  const warnCalls: unknown[][] = [];
  console.warn = (...args: unknown[]) => {
    warnCalls.push(args);
  };
  try {
    const failedRedirectService = new FirebaseAuthService({
      adapter: {
        async getCurrentUser() {
          return null;
        },
        async getRedirectResult() {
          const err = new Error('missing initial state for token=SECRET_JWT') as Error & {
            code: string;
          };
          err.code = 'auth/missing-initial-state';
          throw err;
        },
        async signInWithGooglePopup() {
          return makeStudentUser('uid-x', 'x@tdy.local');
        },
        async signOut() {},
      },
      apiClient: makeMockApiClient('x@tdy.local'),
    });

    const sessionAfterError = await failedRedirectService.getCurrentSession();
    assert.equal(sessionAfterError, null);
    const errMsg = failedRedirectService.consumeAuthError();
    assert.ok(errMsg);
    assert.match(errMsg, /bộ nhớ phiên/i);
    assert.match(errMsg, /Messenger\/Zalo/i);
    assert.match(errMsg, /Safari \(iPhone\)/i);
    assert.match(errMsg, /Chrome \(Android\)/i);
    assert.equal(failedRedirectService.consumeAuthError(), null);
    assert.equal(JSON.stringify(warnCalls).includes('SECRET_JWT'), false);
  } finally {
    console.warn = originalConsoleWarn;
  }

  // 3. Popup blocked on CROSS-ORIGIN authDomain does NOT blindly switch to redirect
  let crossOriginRedirectCalled = false;
  const crossOriginService = new FirebaseAuthService({
    adapter: {
      async getCurrentUser() {
        return null;
      },
      async signInWithGooglePopup() {
        const err = new Error('Popup blocked') as Error & { code: string };
        err.code = 'auth/popup-blocked';
        throw err;
      },
      async signInWithGoogleRedirect() {
        crossOriginRedirectCalled = true;
      },
      isSameOriginAuthDomain() {
        return false;
      },
      isStandalonePwa() {
        return true;
      },
      async signOut() {},
    },
    apiClient: makeMockApiClient('sv@tdy.local'),
  });

  await assert.rejects(
    () => crossOriginService.signInWithGoogle(),
    /chặn cửa sổ đăng nhập Google/,
  );
  assert.equal(crossOriginRedirectCalled, false);

  // 4. Popup blocked on SAME-ORIGIN authDomain automatically falls back to signInWithRedirect and returns null
  let sameOriginRedirectCalls = 0;
  const sameOriginFallbackService = new FirebaseAuthService({
    adapter: {
      async getCurrentUser() {
        return null;
      },
      async signInWithGooglePopup() {
        const err = new Error('Popup blocked') as Error & { code: string };
        err.code = 'auth/popup-blocked';
        throw err;
      },
      async signInWithGoogleRedirect() {
        sameOriginRedirectCalls += 1;
      },
      isSameOriginAuthDomain() {
        return true;
      },
      isStandalonePwa() {
        return false;
      },
      async signOut() {},
    },
    apiClient: makeMockApiClient('sv@tdy.local'),
  });

  const fallbackRes = await sameOriginFallbackService.signInWithGoogle();
  assert.equal(fallbackRes, null);
  assert.equal(sameOriginRedirectCalls, 1);

  // 5. Standalone PWA on SAME-ORIGIN authDomain uses signInWithRedirect directly
  let pwaPopupCalled = false;
  let pwaRedirectCalled = false;
  const pwaService = new FirebaseAuthService({
    adapter: {
      async getCurrentUser() {
        return null;
      },
      async signInWithGooglePopup() {
        pwaPopupCalled = true;
        return makeStudentUser('uid-pwa', 'pwa@tdy.local');
      },
      async signInWithGoogleRedirect() {
        pwaRedirectCalled = true;
      },
      isSameOriginAuthDomain() {
        return true;
      },
      isStandalonePwa() {
        return true;
      },
      async signOut() {},
    },
    apiClient: makeMockApiClient('pwa@tdy.local'),
  });

  const pwaRes = await pwaService.signInWithGoogle();
  assert.equal(pwaRes, null);
  assert.equal(pwaPopupCalled, false);
  assert.equal(pwaRedirectCalled, true);

  // 5b. Mobile Safari (non-PWA) on SAME-ORIGIN authDomain uses signInWithRedirect when shouldPreferRedirectAuth() is true
  let mobilePopupCalled = false;
  let mobileRedirectCalled = false;
  const mobileSafariService = new FirebaseAuthService({
    adapter: {
      async getCurrentUser() {
        return null;
      },
      async signInWithGooglePopup() {
        mobilePopupCalled = true;
        return makeStudentUser('uid-ios', 'ios@tdy.local');
      },
      async signInWithGoogleRedirect() {
        mobileRedirectCalled = true;
      },
      isSameOriginAuthDomain() {
        return true;
      },
      isStandalonePwa() {
        return false;
      },
      shouldPreferRedirectAuth() {
        return true;
      },
      async signOut() {},
    },
    apiClient: makeMockApiClient('ios@tdy.local'),
  });

  const mobileRes = await mobileSafariService.signInWithGoogle();
  assert.equal(mobileRes, null);
  assert.equal(mobilePopupCalled, false);
  assert.equal(mobileRedirectCalled, true);

  // 5c. Desktop browser on SAME-ORIGIN authDomain keeps signInWithPopup when shouldPreferRedirectAuth() is false
  let desktopPopupCalled = false;
  let desktopRedirectCalled = false;
  const desktopService = new FirebaseAuthService({
    adapter: {
      async getCurrentUser() {
        return null;
      },
      async signInWithGooglePopup() {
        desktopPopupCalled = true;
        return makeStudentUser('uid-desk', 'desk@tdy.local');
      },
      async signInWithGoogleRedirect() {
        desktopRedirectCalled = true;
      },
      isSameOriginAuthDomain() {
        return true;
      },
      isStandalonePwa() {
        return false;
      },
      shouldPreferRedirectAuth() {
        return false;
      },
      async signOut() {},
    },
    apiClient: makeMockApiClient('desk@tdy.local'),
  });

  const desktopRes = await desktopService.signInWithGoogle();
  assert.equal(desktopRes?.status, 'active');
  assert.equal(desktopRes?.email, 'desk@tdy.local');
  assert.equal(desktopPopupCalled, true);
  assert.equal(desktopRedirectCalled, false);

  // 6. Error mapping covers unauthorized-domain and cancelled login cleanly
  assert.match(
    mapFirebaseAuthError({ code: 'auth/unauthorized-domain' }).message,
    /Authorized domains/,
  );
  assert.match(
    mapFirebaseAuthError({ code: 'auth/popup-closed-by-user' }).message,
    /đóng cửa sổ đăng nhập Google/,
  );
});

test('Wrangler configs and Vite PWA config keep /__/auth/* and /__/firebase/init.json routed to Worker and excluded from Service Worker navigateFallback', () => {
  const repoRoot = process.cwd();
  for (const fileName of [
    'wrangler.jsonc',
    'wrangler.production.jsonc.example',
    'wrangler.staging.jsonc.example',
  ]) {
    const parsed = JSON.parse(
      stripJsonComments(fs.readFileSync(path.join(repoRoot, fileName), 'utf8')),
    ) as WranglerConfigShape;
    const runFirst = parsed.assets?.run_worker_first ?? [];
    for (const requiredPath of REQUIRED_RUN_WORKER_FIRST_PATHS) {
      assert.equal(
        runFirst.includes(requiredPath),
        true,
        `${fileName} must include "${requiredPath}" in assets.run_worker_first`,
      );
    }
  }

  const viteConfigContent = fs.readFileSync(
    path.join(repoRoot, 'vite.config.ts'),
    'utf8',
  );
  assert.equal(
    viteConfigContent.includes('navigateFallbackDenylist: [/^\\/api(?:\\/|$)/, /^\\/__/]'),
    true,
    'vite.config.ts must exclude /^\\/__/ from Workbox navigateFallback',
  );
});
