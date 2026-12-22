/**
 * Extracts a loggable summary from a Gemini / @google/genai error WITHOUT touching
 * the user's content: only the HTTP status, Google's status/reason codes and the
 * (length-capped) provider message. Pure.
 *
 * The SDK throws an ApiError whose `message` is usually the raw JSON body:
 *   {"error":{"code":400,"message":"API key not valid...","status":"INVALID_ARGUMENT",
 *             "details":[{"@type":".../ErrorInfo","reason":"API_KEY_INVALID"}]}}
 */
export interface ModelErrorInfo {
  httpStatus: number | 'unknown';
  /** Google's canonical status, e.g. INVALID_ARGUMENT, PERMISSION_DENIED, RESOURCE_EXHAUSTED. */
  status: string | null;
  /** Machine reason from error details, e.g. API_KEY_INVALID. */
  reason: string | null;
  message: string | null;
  kind: 'invalid_key' | 'bad_request' | 'quota' | 'unavailable' | 'other';
}

const MAX_MESSAGE = 200;

interface GoogleErrorBody {
  code?: number;
  message?: string;
  status?: string;
  details?: { reason?: string }[];
}

function parseBody(raw: unknown): GoogleErrorBody | null {
  if (typeof raw !== 'string') return null;
  const start = raw.indexOf('{');
  if (start < 0) return null;
  try {
    const parsed = JSON.parse(raw.slice(start));
    return (parsed && typeof parsed === 'object' && 'error' in parsed ? parsed.error : parsed) as GoogleErrorBody;
  } catch {
    return null;
  }
}

function clean(text: unknown): string | null {
  if (typeof text !== 'string' || !text.trim()) return null;
  const one = text.replace(/\s+/g, ' ').trim();
  return one.length > MAX_MESSAGE ? `${one.slice(0, MAX_MESSAGE)}…` : one;
}

export function describeModelError(error: unknown): ModelErrorInfo {
  const e = (error ?? {}) as { status?: unknown; code?: unknown; message?: unknown; error?: unknown };
  const body = parseBody(e.message) ?? (typeof e.error === 'object' ? (e.error as GoogleErrorBody) : null);

  const httpRaw = typeof e.status === 'number' ? e.status : typeof body?.code === 'number' ? body.code : null;
  const httpStatus: number | 'unknown' = httpRaw ?? 'unknown';
  const status = typeof body?.status === 'string' ? body.status : null;
  const reason = body?.details?.find((d) => typeof d?.reason === 'string')?.reason ?? null;
  const message = clean(body?.message ?? e.message);

  let kind: ModelErrorInfo['kind'] = 'other';
  if (reason === 'API_KEY_INVALID' || /api key not valid|api_key_invalid/i.test(message ?? '')) kind = 'invalid_key';
  else if (httpStatus === 401 || httpStatus === 403) kind = 'invalid_key';
  else if (httpStatus === 429 || status === 'RESOURCE_EXHAUSTED') kind = 'quota';
  else if (httpStatus === 503 || status === 'UNAVAILABLE') kind = 'unavailable';
  else if (httpStatus === 400) kind = 'bad_request';

  return { httpStatus, status, reason, message, kind };
}

/** Worth one more try: rate limit (429), server error (500) or overloaded (503). */
export function isRetryableModelError(error: unknown): boolean {
  const info = describeModelError(error);
  return (
    info.httpStatus === 429 ||
    info.httpStatus === 500 ||
    info.httpStatus === 503 ||
    info.status === 'RESOURCE_EXHAUSTED' ||
    info.status === 'UNAVAILABLE' ||
    info.status === 'INTERNAL'
  );
}
