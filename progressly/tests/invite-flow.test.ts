import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { fakeCtx, fakeSupabase } from './helpers/fake-supabase';
import { quickSetup } from '@/server/study';
import {
  buildInviteUrl,
  latinFirstName,
  newBuddyNames,
  parseInviteContext,
} from '@/lib/buddies';
import { isFirstRun, isNonStudyName, studySetupPrefill } from '@/lib/study';
import { postSignInPath } from '@/lib/post-signin';

// ---- the OAuth callback, with a fake Supabase session -----------------------------------------
let fake: ReturnType<typeof fakeSupabase>;
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    ...fake,
    auth: {
      exchangeCodeForSession: async () => ({ data: { session: { user: { id: 'new-user' } } }, error: null }),
    },
  }),
}));

async function callback(cookie?: string) {
  const { GET } = await import('@/app/auth/callback/route');
  const req = new NextRequest('https://app.test/auth/callback?code=oauth-code', {
    headers: cookie ? { cookie } : {},
  });
  return GET(req);
}

describe('invited new user: sign-in -> auto-accept -> Quick Setup -> timer', () => {
  beforeEach(() => {
    fake = fakeSupabase({}, { accept_buddy_invite: [{ status: 'connected', inviter_name: 'Zayed', room_id: null }] });
  });

  it('the sign-in callback accepts the invite and lands on Home, never on /onboarding', async () => {
    const res = await callback(`progressly_next=${encodeURIComponent('/invite/ABC234')}`);
    expect(fake.rpcCalls).toContain('accept_buddy_invite');
    const target = new URL(res.headers.get('location')!);
    expect(target.pathname).toBe('/dashboard');
    expect(target.searchParams.get('joined')).toBe('Zayed');
    expect(target.pathname).not.toContain('onboarding');
    // The one-time cookie is cleared.
    expect(res.headers.get('set-cookie')).toContain('progressly_next=;');
  });

  it('a normal sign-in (no invite) also goes straight to Home', async () => {
    const res = await callback();
    expect(new URL(res.headers.get('location')!).pathname).toBe('/dashboard');
    expect(fake.rpcCalls).not.toContain('accept_buddy_invite');
  });

  it('falls back to the invite page when auto-accept cannot connect', () => {
    expect(postSignInPath({ inviteCode: 'ABC234', accept: { status: 'self', inviter_name: null } })).toBe('/invite/ABC234');
    expect(postSignInPath({ inviteCode: 'ABC234', accept: null })).toBe('/invite/ABC234');
  });

  it('Home opens Quick Setup for a brand-new user only', () => {
    expect(isFirstRun({ study_available: true, study: null, challenge: null })).toBe(true);
    expect(isFirstRun({ study_available: true, study: null, challenge: { id: 1 } })).toBe(false);
    expect(isFirstRun({ study_available: true, study: {}, challenge: null })).toBe(false);
    expect(isFirstRun({ study_available: false, study: null, challenge: null })).toBe(false);
  });

  it('Quick Setup saves the profile, creates the 100-day sprint and starts the timer on the first subject', async () => {
    const profileRow = {
      display_name: 'Rafi',
      subjects: ['Physics', 'Math'],
      daily_target_minutes: 360,
      exam_date: null,
      show_live_status: true,
      show_non_study: false,
    };
    const created = {
      id: 'ch-1', user_id: 'new-user', name: '100-day study sprint', start_date: '2026-12-20', end_date: '2027-03-29',
      duration_days: 100, commitments: [], status: 'active', success_threshold: 70,
    };
    const supabase = fakeSupabase({
      study_profiles: { rows: [], inserted: profileRow },
      category: { rows: [{ id: 7, name: 'Physics', color: '#fff', user_id: 'user-1' }, { id: 8, name: 'Math', color: '#fff', user_id: 'user-1' }] },
      challenges: { rows: [], inserted: created },
      user_sessions: { rows: [{ id: 1, current_effective_date: '2026-12-20' }] },
    });

    const res = await quickSetup(fakeCtx(supabase), {
      daily_hours: 6,
      subjects: ['Physics', 'Math'],
      exam_date: null,
      display_name: 'Rafi',
      start_timer: true,
    });

    expect(res.profile.subjects).toEqual(['Physics', 'Math']);
    expect(res.created_plan).toBe(true);
    expect(res.timer_started).toBe(true);
    expect(supabase.calls.some((c) => c.table === 'study_profiles' && c.op === 'upsert')).toBe(true);
    expect(supabase.calls.some((c) => c.table === 'challenges' && c.op === 'insert')).toBe(true);
    expect(supabase.calls.some((c) => c.table === 'user_sessions' && c.op === 'update')).toBe(true);
  });

  it('old /onboarding just redirects to /dashboard', async () => {
    const { default: Onboarding } = await import('@/app/onboarding/page');
    expect(() => Onboarding()).toThrow(/NEXT_REDIRECT/);
  });
});

describe('invite link context', () => {
  it('adds a Latin first name to the link and reads it back', () => {
    const url = buildInviteUrl('https://app.test', 'ABC234', { dayNumber: 4, studiedMinutes: 130, firstName: 'Zayed' });
    expect(url).toBe('https://app.test/invite/ABC234?d=4&m=130&n=Zayed');
    const q = Object.fromEntries(new URL(url).searchParams) as { d: string; m: string; n: string };
    expect(parseInviteContext(q)).toEqual({ name: 'Zayed', minutes: 130, day: 4 });
  });

  it('drops Bangla or malicious names and garbage numbers', () => {
    expect(latinFirstName('জায়েদ হামিদ')).toBe('');
    expect(latinFirstName('<script>')).toBe('');
    expect(latinFirstName('Zayed Bin Hamid')).toBe('Zayed');
    expect(parseInviteContext({ n: 'জায়েদ', m: '-5', d: 'x' })).toEqual({ name: '', minutes: null, day: null });
  });

  it('the inviter is told only about buddies they have not seen', () => {
    const now = [{ buddy_id: 'a', display_name: 'Rafi' }, { buddy_id: 'b', display_name: 'Nila' }];
    expect(newBuddyNames(null, now)).toEqual([]); // first visit: no toast storm
    expect(newBuddyNames(['a'], now)).toEqual(['Nila']);
    expect(newBuddyNames(['a', 'b'], now)).toEqual([]);
  });
});

describe('Quick Setup prefill', () => {
  it('never prefills obvious non-study categories', () => {
    for (const n of [
      'Youtube', 'Social Media', 'Sleep', 'Eating & Nutrition', 'Work', 'Family & Social', 'Leisure & Hobbies',
      'Transportation', 'Home & Chores', 'Personal Time', 'Health & Fitness', 'Spiritual & Faith',
    ]) {
      expect(isNonStudyName(n), n).toBe(true);
    }
    expect(isNonStudyName('Physics')).toBe(false);
    expect(isNonStudyName('Homework')).toBe(false);
    const p = studySetupPrefill(null, [{ name: 'Youtube' }, { name: 'Physics' }, { name: 'Sleep' }], '2026-12-20');
    expect(p.subjects).toEqual(['Physics']);
  });

  it('falls back to defaults when only non-study categories exist', () => {
    expect(studySetupPrefill(null, [{ name: 'Youtube' }], '2026-12-20').subjects).toEqual(['Physics', 'Chemistry', 'Math']);
  });
});
