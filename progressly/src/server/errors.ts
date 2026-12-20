import 'server-only';
import { NextResponse } from 'next/server';

/** An error whose message is safe to show to the user. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const unauthorized = () => new ApiError(401, 'Please sign in to continue.', 'unauthorized');
export const badRequest = (message: string) => new ApiError(400, message, 'bad_request');
export const notFound = (message = 'Not found.') => new ApiError(404, message, 'not_found');

interface PostgrestLikeError {
  code?: string;
  message?: string;
}

/**
 * Converts a Supabase/PostgREST error into a safe ApiError.
 * PRIVACY: only the operation name and the SQLSTATE code are logged - never
 * `error.message`/`details`, which can embed user data (e.g. duplicate keys).
 */
export function dbError(op: string, error: PostgrestLikeError): ApiError {
  console.error('[db]', { op, code: error.code ?? 'unknown' });
  if (error.code === '23505') return new ApiError(409, 'That already exists.', 'conflict');
  if (error.code === '23503') return new ApiError(400, 'A referenced item does not exist.', 'bad_reference');
  if (error.code === '42501') return new ApiError(403, 'You do not have access to that.', 'forbidden');
  if (error.code === '22P02' || error.code === '22007') return new ApiError(400, 'Invalid value.', 'bad_value');
  return new ApiError(500, 'Something went wrong. Please try again.', 'db_error');
}

/** Throws a safe ApiError if a Supabase result carries an error. */
export function unwrap<T>(
  op: string,
  result: { data: T | null; error: PostgrestLikeError | null }
): T | null {
  if (result.error) throw dbError(op, result.error);
  return result.data;
}

/** Same as unwrap but guarantees a non-null value. */
export function unwrapRequired<T>(
  op: string,
  result: { data: T | null; error: PostgrestLikeError | null }
): T {
  const data = unwrap(op, result);
  if (data === null || data === undefined) throw new ApiError(404, 'Not found.', 'not_found');
  return data;
}

/** Turns any thrown value into a JSON response without leaking internals. */
export function errorResponse(error: unknown): NextResponse {
  if (error instanceof ApiError) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  }
  console.error('[unhandled]', { name: error instanceof Error ? error.name : typeof error });
  return NextResponse.json(
    { error: 'Something went wrong. Please try again.', code: 'internal' },
    { status: 500 }
  );
}
