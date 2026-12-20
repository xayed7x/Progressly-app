import { describe, expect, it } from 'vitest';
import { assertCategoryOwned } from '@/server/categories';
import { createActivity, updateActivity } from '@/server/activities';
import { ApiError } from '@/server/errors';
import { fakeCtx, fakeSupabase } from './helpers/fake-supabase';

const valid = {
  activity_name: 'Deep work',
  start_time: '09:00',
  end_time: '10:00',
  category_id: 99,
};

describe('category ownership', () => {
  it("rejects a category that isn't the caller's", async () => {
    // The query is filtered by user_id, so someone else's category simply isn't found.
    const supabase = fakeSupabase({ category: { rows: [] } });
    await expect(assertCategoryOwned(fakeCtx(supabase), 99)).rejects.toMatchObject({
      status: 400,
    });
  });

  it('accepts the caller\'s own category', async () => {
    const supabase = fakeSupabase({
      category: { rows: [{ id: 5, name: 'Work', color: '#fff', user_id: 'user-1' }] },
    });
    await expect(assertCategoryOwned(fakeCtx(supabase), 5)).resolves.toMatchObject({ id: 5 });
  });

  it('createActivity rejects a foreign category and never inserts', async () => {
    const supabase = fakeSupabase({ category: { rows: [] } });
    const err = await createActivity(fakeCtx(supabase), valid).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(400);
    expect(supabase.calls.some((c) => c.table === 'loggedactivity' && c.op === 'insert')).toBe(false);
  });

  it('updateActivity rejects a foreign category and never updates', async () => {
    const existing = {
      id: 1,
      user_id: 'user-1',
      activity_name: 'x',
      start_time: '09:00:00',
      end_time: '10:00:00',
      activity_date: '2026-12-20T00:00:00',
      effective_date: '2026-12-20',
      category_id: 5,
    };
    const supabase = fakeSupabase({ loggedactivity: { rows: [existing] }, category: { rows: [] } });
    const err = await updateActivity(fakeCtx(supabase), 1, { category_id: 99 }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(400);
    expect(supabase.calls.some((c) => c.table === 'loggedactivity' && c.op === 'update')).toBe(false);
  });
});
