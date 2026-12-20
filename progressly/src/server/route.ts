import 'server-only';
import { NextResponse } from 'next/server';
import { requireContext, type Ctx } from './context';
import { badRequest, errorResponse } from './errors';

/**
 * Wraps a route handler: authenticates, injects the context, converts thrown
 * errors into safe JSON. Usage: `export const GET = route(async (ctx, req) => ...)`.
 */
export function route<A extends unknown[]>(
  handler: (ctx: Ctx, request: Request, ...rest: A) => Promise<unknown>
) {
  return async (request: Request, ...rest: A): Promise<NextResponse> => {
    try {
      const ctx = await requireContext();
      const result = await handler(ctx, request, ...rest);
      if (result instanceof NextResponse) return result;
      return NextResponse.json(result ?? { success: true }, {
        headers: { 'Cache-Control': 'no-store' },
      });
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export async function readJson<T = unknown>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw badRequest('Invalid request body.');
  }
}

/** Runs a server action body and returns `{ success, data? , error? }` (never throws). */
export async function action<T>(
  fn: (ctx: Ctx) => Promise<T>
): Promise<{ success: true; data: T } | { success: false; error: string }> {
  try {
    const ctx = await requireContext();
    return { success: true, data: await fn(ctx) };
  } catch (error) {
    const response = errorResponse(error);
    const body = (await response.json()) as { error: string };
    return { success: false, error: body.error };
  }
}
