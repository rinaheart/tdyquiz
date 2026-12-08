const FIREBASE_PROJECT_ID_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

const ALLOWED_PROXY_METHODS = new Set(['GET', 'HEAD', 'POST', 'OPTIONS']);

const HOP_BY_HOP_REQUEST_HEADERS = new Set([
  'host',
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'forwarded',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-real-ip',
  'true-client-ip',
]);

const HOP_BY_HOP_RESPONSE_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

const PROXY_ERROR_HEADERS: Readonly<Record<string, string>> = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};

export interface FirebaseAuthProxyOptions {
  firebaseProjectId?: string;
  fetchImpl?: typeof fetch;
}

export function isValidFirebaseProjectId(projectId: string | undefined): boolean {
  if (typeof projectId !== 'string') {
    return false;
  }
  const trimmed = projectId.trim();
  return FIREBASE_PROJECT_ID_REGEX.test(trimmed);
}

/**
 * Matches Firebase Auth helper routes that must be transparently reverse-proxied
 * on the app's own origin to prevent third-party storage partitioning on mobile browsers:
 * - `/__/auth/*` (handler, iframe, helper scripts, OAuth callback)
 * - `/__/firebase/init.json` (Firebase Hosting auto-init config used by helper pages)
 */
export function isFirebaseAuthHelperPath(pathname: string): boolean {
  if (pathname === '/__/firebase/init.json') {
    return true;
  }
  return pathname.startsWith('/__/auth/');
}

function hasUnsafePathSequence(pathname: string): boolean {
  if (pathname.includes('\\') || pathname.includes('..')) {
    return true;
  }
  // Reject percent-encoded traversal or path separators
  if (/%2e/i.test(pathname) || /%2f/i.test(pathname) || /%5c/i.test(pathname)) {
    return true;
  }
  return false;
}

export function buildUpstreamFirebaseAuthUrl(
  requestUrl: URL,
  firebaseProjectId: string,
): URL | null {
  const projectId = firebaseProjectId.trim();
  if (!isValidFirebaseProjectId(projectId)) {
    return null;
  }
  if (!isFirebaseAuthHelperPath(requestUrl.pathname)) {
    return null;
  }
  if (hasUnsafePathSequence(requestUrl.pathname)) {
    return null;
  }

  const upstreamOrigin = `https://${projectId}.firebaseapp.com`;
  const upstreamUrl = new URL(
    `${requestUrl.pathname}${requestUrl.search}`,
    upstreamOrigin,
  );

  if (
    upstreamUrl.origin !== upstreamOrigin ||
    !isFirebaseAuthHelperPath(upstreamUrl.pathname)
  ) {
    return null;
  }

  return upstreamUrl;
}

function sanitizeForwardHeaders(incomingHeaders: Headers): Headers {
  const connectionTokens = new Set<string>();
  const connectionHeader = incomingHeaders.get('connection');
  if (connectionHeader) {
    for (const token of connectionHeader.split(',')) {
      const normalized = token.trim().toLowerCase();
      if (normalized) {
        connectionTokens.add(normalized);
      }
    }
  }

  const sanitized = new Headers();
  incomingHeaders.forEach((value, rawName) => {
    const name = rawName.toLowerCase();
    if (
      HOP_BY_HOP_REQUEST_HEADERS.has(name) ||
      connectionTokens.has(name) ||
      name.startsWith('cf-')
    ) {
      return;
    }
    sanitized.append(rawName, value);
  });

  return sanitized;
}

function rewriteUpstreamLocationIfSelf(
  locationValue: string,
  upstreamOrigin: string,
  requestOrigin: string,
): string {
  try {
    const resolved = new URL(locationValue, upstreamOrigin);
    if (
      resolved.origin === upstreamOrigin &&
      isFirebaseAuthHelperPath(resolved.pathname)
    ) {
      return `${requestOrigin}${resolved.pathname}${resolved.search}${resolved.hash}`;
    }
  } catch {
    // Preserve non-URL or unusual Location values verbatim
  }
  return locationValue;
}

function buildProxyResponseHeaders(
  upstreamHeaders: Headers,
  upstreamOrigin: string,
  requestOrigin: string,
): Headers {
  const connectionTokens = new Set<string>();
  const connectionHeader = upstreamHeaders.get('connection');
  if (connectionHeader) {
    for (const token of connectionHeader.split(',')) {
      const normalized = token.trim().toLowerCase();
      if (normalized) {
        connectionTokens.add(normalized);
      }
    }
  }

  const responseHeaders = new Headers();
  upstreamHeaders.forEach((value, rawName) => {
    const name = rawName.toLowerCase();
    if (
      HOP_BY_HOP_RESPONSE_HEADERS.has(name) ||
      connectionTokens.has(name) ||
      name === 'set-cookie'
    ) {
      return;
    }
    if (name === 'location') {
      responseHeaders.set(
        rawName,
        rewriteUpstreamLocationIfSelf(value, upstreamOrigin, requestOrigin),
      );
      return;
    }
    responseHeaders.append(rawName, value);
  });

  const headersWithGetSetCookie = upstreamHeaders as Headers & {
    getSetCookie?: () => string[];
  };
  if (typeof headersWithGetSetCookie.getSetCookie === 'function') {
    for (const cookie of headersWithGetSetCookie.getSetCookie()) {
      responseHeaders.append('set-cookie', cookie);
    }
  } else {
    const singleCookie = upstreamHeaders.get('set-cookie');
    if (singleCookie) {
      responseHeaders.append('set-cookie', singleCookie);
    }
  }

  return responseHeaders;
}

function proxyErrorResponse(
  status: number,
  message: string,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      ...PROXY_ERROR_HEADERS,
      ...extraHeaders,
    },
  });
}

/**
 * Transparently reverse-proxies Firebase Auth helper requests (`/__/auth/*` and
 * `/__/firebase/init.json`) to `https://<FIREBASE_PROJECT_ID>.firebaseapp.com`.
 *
 * Uses `redirect: 'manual'` instead of 302-redirecting clients to `firebaseapp.com`,
 * preserves exact query strings, HTTP methods, request bodies, status codes, and
 * `Set-Cookie` headers, and avoids leaking OAuth query parameters into logs.
 */
export async function proxyFirebaseAuthRequest(
  request: Request,
  options: FirebaseAuthProxyOptions,
): Promise<Response> {
  const method = request.method.toUpperCase();
  if (!ALLOWED_PROXY_METHODS.has(method)) {
    return proxyErrorResponse(405, 'Method Not Allowed', {
      allow: 'GET, HEAD, POST, OPTIONS',
    });
  }

  const requestUrl = new URL(request.url);
  const projectId = (options.firebaseProjectId ?? '').trim();
  if (!isValidFirebaseProjectId(projectId)) {
    console.error('[worker] Missing or invalid FIREBASE_PROJECT_ID for auth helper proxy', {
      pathname: requestUrl.pathname,
    });
    return proxyErrorResponse(500, 'Firebase auth proxy is not configured.');
  }

  const upstreamUrl = buildUpstreamFirebaseAuthUrl(requestUrl, projectId);
  if (!upstreamUrl) {
    return proxyErrorResponse(400, 'Invalid Firebase auth helper path.');
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const forwardHeaders = sanitizeForwardHeaders(request.headers);
  const init: RequestInit = {
    method,
    headers: forwardHeaders,
    redirect: 'manual',
  };

  if (method !== 'GET' && method !== 'HEAD') {
    init.body = request.body;
  }

  let upstreamResponse: Response;
  try {
    upstreamResponse = await fetchImpl(upstreamUrl.toString(), init);
  } catch {
    // Log pathname & method only — never log query strings containing OAuth code/state/apiKey
    console.error('[worker] Firebase auth helper proxy upstream request failed', {
      pathname: requestUrl.pathname,
      method,
    });
    return proxyErrorResponse(502, 'Bad Gateway');
  }

  const responseHeaders = buildProxyResponseHeaders(
    upstreamResponse.headers,
    upstreamUrl.origin,
    requestUrl.origin,
  );

  return new Response(method === 'HEAD' ? null : upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: responseHeaders,
  });
}
