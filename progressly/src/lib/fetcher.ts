// Same-origin API helpers. Auth is the Supabase session cookie; there are no
// bearer tokens and no separate API host any more.
import { syncBrowserTimezone } from '@/lib/time/browser-timezone';

export class ApiClientError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

/** fetch() against our own /api routes; throws ApiClientError with a user-safe message. */
export async function apiFetch<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  syncBrowserTimezone(); // so the server computes "today" in the user's timezone
  const res = await fetch(path, {
    ...init,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });

  if (!res.ok) {
    let message = 'Something went wrong. Please try again.';
    try {
      const body = await res.json();
      if (body && typeof body.error === 'string') message = body.error;
    } catch {
      /* non-JSON error body */
    }
    throw new ApiClientError(message, res.status);
  }
  return (await res.json()) as T;
}

/** SWR fetcher: `useSWR('/api/...', fetcher)`. */
export const fetcher = <T = unknown>(url: string) => apiFetch<T>(url);
