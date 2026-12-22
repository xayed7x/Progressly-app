import type { Ctx } from '@/server/context';

interface TableFixture {
  /** Rows returned by a select (awaited directly, or .single()/.maybeSingle() -> first row). */
  rows?: unknown[];
  /** Row returned by update(...).select().single(). */
  updated?: unknown;
  /** Row returned by insert/upsert(...).select().single() (falls back to rows[0]). */
  inserted?: unknown;
}

export interface FakeSupabase {
  from: (table: string) => unknown;
  rpc: (fn: string, args?: unknown) => Promise<{ data: unknown; error: unknown }>;
  calls: { table: string; op: string }[];
  rpcCalls: string[];
}

/** A minimal chainable stand-in for the Supabase client. No network, no database. */
export function fakeSupabase(
  tables: Record<string, TableFixture> = {},
  rpcs: Record<string, unknown> = {}
): FakeSupabase {
  const calls: { table: string; op: string }[] = [];
  const rpcCalls: string[] = [];

  const from = (table: string) => {
    const fixture = tables[table] ?? {};
    let mode: 'select' | 'update' | 'insert' | 'delete' = 'select';
    const builder: Record<string, unknown> = {};
    const chain = () => builder;
    for (const m of ['select', 'eq', 'neq', 'gte', 'lte', 'gt', 'lt', 'in', 'order', 'limit', 'range', 'is', 'ilike']) {
      builder[m] = chain;
    }
    for (const m of ['update', 'insert', 'upsert', 'delete'] as const) {
      builder[m] = () => {
        mode = m === 'upsert' ? 'insert' : m;
        calls.push({ table, op: m });
        return builder;
      };
    }
    const first = () => ({
      data:
        mode === 'update'
          ? (fixture.updated ?? null)
          : mode === 'insert' && fixture.inserted !== undefined
            ? fixture.inserted
            : ((fixture.rows ?? [])[0] ?? null),
      error: null,
    });
    builder.single = () => Promise.resolve(first());
    builder.maybeSingle = () => Promise.resolve(first());
    builder.then = (resolve: (v: unknown) => unknown) =>
      Promise.resolve({ data: fixture.rows ?? [], error: null }).then(resolve);
    return builder;
  };

  const rpc = async (fn: string) => {
    rpcCalls.push(fn);
    return { data: rpcs[fn] ?? null, error: null };
  };

  return { from, rpc, calls, rpcCalls };
}

export function fakeCtx(supabase: FakeSupabase, overrides: Partial<Ctx> = {}): Ctx {
  return {
    supabase: supabase as unknown as Ctx['supabase'],
    userId: 'user-1',
    timeZone: 'Asia/Dhaka',
    dayStartHour: 4,
    weekStartDay: 6,
    now: new Date('2026-12-20T10:00:00Z'),
    ...overrides,
  };
}
