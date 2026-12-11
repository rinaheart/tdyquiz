export type ApiErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'CONFLICT'
  | 'INSUFFICIENT_QUESTIONS'
  | 'TOPIC_FORBIDDEN'
  | 'REQUEST_ALREADY_REVIEWED'
  | 'ATTEMPT_NOT_IN_PROGRESS'
  | 'ATTEMPT_NOT_SUBMITTED'
  | 'EMAIL_CONFLICT'
  | 'IDENTITY_CONFLICT'
  | 'ATTEMPT_FINALIZING'
  | 'ACCOUNT_BLOCKED'
  | 'PAYLOAD_TOO_LARGE'
  | 'RATE_LIMIT_EXCEEDED'
  | 'RATE_LIMITED'
  | 'RATE_LIMIT_UNAVAILABLE'
  | 'METHOD_NOT_ALLOWED'
  | 'SERVICE_UNAVAILABLE'
  | 'INTERNAL_ERROR'
  | 'LESSON_IN_USE'
  | 'USER_HAS_IMMUTABLE_HISTORY'
  | 'QUESTION_IN_USE'
  | 'MISSING_COURSE_LESSONS'
  | 'LESSON_SYNTAX_ERROR'
  | 'STUDENT_MEMBER_PARSE_ERROR'
  | 'STUDENT_ROSTER_PARSE_ERROR'
  | 'STUDENT_CODE_CONFLICT';

export const JSON_SECURITY_HEADERS: Record<string, string> = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'strict-transport-security': 'max-age=31536000',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'cross-origin-resource-policy': 'same-origin',
};

export class ApiHttpError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly details?: unknown;
  readonly headers?: Record<string, string>;

  constructor(
    status: number,
    code: ApiErrorCode,
    message: string,
    options?: {
      details?: unknown;
      headers?: Record<string, string>;
    },
  ) {
    super(message);
    this.name = 'ApiHttpError';
    this.status = status;
    this.code = code;
    this.details = options?.details;
    this.headers = options?.headers;
  }
}

export function jsonApiResponse(
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...JSON_SECURITY_HEADERS,
      ...extraHeaders,
    },
  });
}

function isDatabaseSchemaMismatchError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? `${error.message} ${String((error as { cause?: unknown }).cause ?? '')}`
      : String(error ?? '');
  return /\bno such (?:table|column)\b/i.test(message);
}

export function apiErrorResponse(error: unknown): Response {
  if (error instanceof ApiHttpError) {
    return jsonApiResponse(
      {
        error: {
          code: error.code,
          message: error.message,
          ...(error.details !== undefined ? { details: error.details } : {}),
        },
      },
      error.status,
      error.headers,
    );
  }

  if (isDatabaseSchemaMismatchError(error)) {
    console.error('[worker/api] D1 schema migration required', error);
    return jsonApiResponse(
      {
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message:
            'Cơ sở dữ liệu D1 chưa được cập nhật migration mới nhất. Vui lòng chạy migration cho D1 rồi thử lại.',
        },
      },
      503,
    );
  }

  console.error('[worker/api] Unhandled API error', error);
  return jsonApiResponse(
    {
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Đã xảy ra lỗi máy chủ nội bộ. Vui lòng thử lại sau.',
      },
    },
    500,
  );
}
