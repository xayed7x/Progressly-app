import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StudySetupCard } from '@/app/dashboard/_components/StudySetupCard';
import { needsStudySetup, studySetupPrefill } from '@/lib/study';
import { quickSetup } from '@/server/study';
import { fakeCtx, fakeSupabase } from './helpers/fake-supabase';
import type { Commitment } from '@/lib/types';

// Someone who started before the study profile existed: an active challenge, study tables
// available, but no profile saved.
const studyCommitment: Commitment = {
  id: 'c1',
  habit: 'Study',
  target: 5,
  unit: 'hours',
  frequency: 'daily',
  category: 'Study',
};
const activeChallengeView = { state: 'active', commitments: [studyCommitment] };
// The server only sends study categories (never Sleep, Work...), including the generic legacy "Study" one.
const categories = [{ name: 'Study' }, { name: 'Physics' }, { name: 'Chemistry' }];

describe('existing user without a study profile', () => {
  it('sees the "Set up your study profile" card on Home', () => {
    const data = { study_available: true, study: null };
    expect(needsStudySetup(data)).toBe(true);
    const html = renderToStaticMarkup(createElement(StudySetupCard, { data, onStart: () => {} }));
    expect(html).toContain('Set up your study profile (1 min)');
  });

  it('does not see it once a profile exists, or when study tables are not available', () => {
    for (const data of [
      { study_available: true, study: { profile: {} } },
      { study_available: false, study: null },
    ]) {
      expect(needsStudySetup(data)).toBe(false);
      expect(renderToStaticMarkup(createElement(StudySetupCard, { data, onStart: () => {} }))).toBe('');
    }
  });

  it('prefills Quick Setup from the active challenge and their own categories', () => {
    const p = studySetupPrefill(activeChallengeView, categories, '2026-12-20');
    expect(p.hours).toBe(5);
    expect(p.subjects).toEqual(['Physics', 'Chemistry']); // the generic legacy "Study" category is not a subject
    expect(p.examDate).toBe('');
  });

  it('prefers a saved profile over the plan', () => {
    const p = studySetupPrefill(activeChallengeView, categories, '2026-12-20', {
      subjects: ['Biology'],
      daily_target_minutes: 450,
      exam_date: '2027-02-01',
    });
    expect(p).toEqual({ hours: 7.5, subjects: ['Biology'], examDate: '2027-02-01' });
  });

  it('completing setup creates a profile and does NOT create a second challenge', async () => {
    const profileRow = {
      display_name: 'Zayed',
      subjects: ['Physics', 'Chemistry'],
      daily_target_minutes: 300,
      exam_date: null,
      show_live_status: true,
      show_non_study: false,
    };
    const active = {
      id: 'ch-1',
      user_id: 'user-1',
      name: 'My sprint',
      start_date: '2026-12-10',
      end_date: '2027-03-20',
      duration_days: 100,
      commitments: [studyCommitment],
      status: 'active',
      success_threshold: 70,
    };
    const supabase = fakeSupabase({
      study_profiles: { rows: [], inserted: profileRow },
      category: { rows: [{ id: 1, name: 'Physics', color: '#fff', user_id: 'user-1' }, { id: 2, name: 'Chemistry', color: '#fff', user_id: 'user-1' }] },
      challenges: { rows: [active] },
    });

    const res = await quickSetup(fakeCtx(supabase), {
      daily_hours: 5,
      subjects: ['Physics', 'Chemistry'],
      exam_date: null,
      display_name: 'Zayed',
    });

    expect(res.created_plan).toBe(false);
    expect(res.profile.subjects).toEqual(['Physics', 'Chemistry']);
    expect(res.challenge?.id).toBe('ch-1');
    expect(supabase.calls.some((c) => c.table === 'study_profiles' && c.op === 'upsert')).toBe(true);
    // No new challenge row, and the active one is not retired.
    expect(supabase.calls.filter((c) => c.table === 'challenges' && ['insert', 'update'].includes(c.op))).toEqual([]);
  });

  it('"Start a new sprint" (new_plan) does create one', async () => {
    const profileRow = { display_name: 'Z', subjects: ['Physics'], daily_target_minutes: 300, exam_date: null, show_live_status: true, show_non_study: false };
    const active = { id: 'ch-1', user_id: 'user-1', name: 'x', start_date: '2026-12-10', end_date: '2027-03-20', duration_days: 100, commitments: [studyCommitment], status: 'active', success_threshold: 70 };
    const supabase = fakeSupabase({
      study_profiles: { rows: [profileRow], inserted: profileRow },
      category: { rows: [{ id: 1, name: 'Physics', color: '#fff', user_id: 'user-1' }] },
      challenges: { rows: [active], inserted: { ...active, id: 'ch-2' } },
    });
    const res = await quickSetup(fakeCtx(supabase), { daily_hours: 5, subjects: ['Physics'], new_plan: true });
    expect(res.created_plan).toBe(true);
    expect(supabase.calls.some((c) => c.table === 'challenges' && c.op === 'insert')).toBe(true);
  });
});
