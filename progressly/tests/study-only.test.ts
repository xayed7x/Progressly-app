import { describe, expect, it } from 'vitest';
import { createActivity, listActivitiesBetween, updateActivity } from '@/server/activities';
import { loadStudyScope } from '@/server/study-scope';
import { fakeCtx, fakeSupabase } from './helpers/fake-supabase';

const cats = [
  { id: 1, name: 'Physics', color: '#4ECDC4', user_id: 'user-1' },
  { id: 2, name: 'Sleep', color: '#4f46e5', user_id: 'user-1' },
  { id: 3, name: 'Study', color: '#22c55e', user_id: 'user-1' },
  { id: 4, name: 'Work', color: '#3b82f6', user_id: 'user-1' },
];
const profile = { study_profiles: { rows: [{ subjects: ['Physics'] }] } };

describe('study-only scope', () => {
  it('only the user\'s subjects and the legacy "Study" category count; Sleep and Work never do', async () => {
    const scope = await loadStudyScope(fakeCtx(fakeSupabase({ category: { rows: cats }, ...profile })));
    expect([...scope.categories.values()].map((c) => c.name).sort()).toEqual(['Physics', 'Study']);
  });

  it('a session cannot be saved under a non-study category', async () => {
    const supabase = fakeSupabase({ category: { rows: cats }, ...profile });
    for (const category_id of [2, 4]) {
      const err = await createActivity(fakeCtx(supabase), { start_time: '09:00', end_time: '10:00', category_id }).catch((e) => e);
      expect(err.status).toBe(400);
    }
    expect(supabase.calls.some((c) => c.table === 'loggedactivity' && c.op === 'insert')).toBe(false);
  });

  it('a session needs a subject', async () => {
    const supabase = fakeSupabase({ category: { rows: cats }, ...profile });
    const err = await createActivity(fakeCtx(supabase), { start_time: '09:00', end_time: '10:00' }).catch((e) => e);
    expect(err.status).toBe(400);
  });

  it('with no study category at all, nothing is listed (and no query runs)', async () => {
    const supabase = fakeSupabase({ category: { rows: [cats[1], cats[3]] }, ...profile });
    expect(await listActivitiesBetween(fakeCtx(supabase), '2026-12-01', '2026-12-20')).toEqual([]);
    expect(supabase.calls).toEqual([]);
  });

  it('editing a past session\'s subject: allowed to another study subject, refused for a non-study one', async () => {
    const past = { id: 5, activity_name: 'Study', start_time: '09:00:00', end_time: '10:00:00', activity_date: '', effective_date: '2026-12-01', category_id: 1 };
    const supabase = fakeSupabase({ category: { rows: cats }, ...profile, loggedactivity: { updated: { ...past, category_id: 3 } } });
    const ok = await updateActivity(fakeCtx(supabase), 5, { start_time: '09:00', end_time: '10:00', category_id: 3 });
    expect(ok.category?.name).toBe('Study');
    expect(ok.effective_date).toBe('2026-12-01'); // the day does not move
    const err = await updateActivity(fakeCtx(supabase), 5, { start_time: '09:00', end_time: '10:00', category_id: 2 }).catch((e) => e);
    expect(err.status).toBe(400);
  });
});
