import 'server-only';
import { dbError } from './errors';

const PAGE_SIZE = 1000; // PostgREST returns at most 1000 rows per request

/**
 * Reads every row of a query, page by page (a plain select silently truncates
 * at 1000 rows). `build` must apply a deterministic `.order(...)`.
 */
export async function fetchAllRows<T>(
  op: string,
  build: (
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: { code?: string } | null }>
): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await build(from, from + PAGE_SIZE - 1);
    if (error) throw dbError(op, error);
    const rows = data ?? [];
    all.push(...rows);
    if (rows.length < PAGE_SIZE) break;
  }
  return all;
}
