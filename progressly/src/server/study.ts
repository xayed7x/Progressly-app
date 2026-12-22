import 'server-only';
import { z } from 'zod';
import type { Ctx } from './context';
import { ApiError, badRequest, unwrap } from './errors';
import { createCategory, listCategories } from './categories';
import { createChallenge, getCurrentChallenge } from './challenges';
import { refreshMetrics } from './metrics';
import { trackEvent } from './events';
import { startActiveTimer } from './session';
import { getEffectiveDate } from './effective-date';
import { addDays, isValidDateStr } from '@/lib/time';
import { isMissingStudySchema } from './study-errors';
import { hoursToMinutes, normalizeSubjects, MAX_SUBJECTS } from '@/lib/study';
import type { ChallengeView, StudyProfile, StudyState } from '@/lib/types';

export const STUDY_PLAN_COMMITMENT_ID = 'study-target';
export const DEFAULT_PLAN_DAYS = 100;

export { isMissingStudySchema } from './study-errors';

interface ProfileRow {
  display_name: string;
  subjects: string[] | null;
  daily_target_minutes: number;
  exam_date: string | null;
  show_live_status: boolean;
}

function toProfile(row: ProfileRow): StudyProfile {
  return {
    display_name: row.display_name ?? '',
    subjects: row.subjects ?? [],
    daily_target_minutes: row.daily_target_minutes ?? 0,
    exam_date: row.exam_date,
    show_live_status: row.show_live_status,
  };
}

/** Loads the study profile + targets for the day being lived. `available:false` = migration not applied. */
export async function loadStudy(
  ctx: Ctx,
  effectiveDate: string
): Promise<{ available: boolean; study: StudyState | null }> {
  const tomorrow = addDays(effectiveDate, 1);
  // Profile and the two day targets are independent: one round trip instead of two.
  const [profileRes, targetsRes] = await Promise.all([
    ctx.supabase
      .from('study_profiles')
      .select('display_name, subjects, daily_target_minutes, exam_date, show_live_status')
      .eq('user_id', ctx.userId)
      .maybeSingle(),
    ctx.supabase
      .from('study_day_targets')
      .select('target_date, minutes')
      .eq('user_id', ctx.userId)
      .in('target_date', [effectiveDate, tomorrow]),
  ]);
  if (isMissingStudySchema(profileRes.error)) return { available: false, study: null };
  const row = unwrap('study.profile', profileRes) as ProfileRow | null;
  if (!row) return { available: true, study: null };
  const targets = (unwrap('study.dayTargets', targetsRes) ?? []) as { target_date: string; minutes: number }[];

  const today = targets.find((t) => t.target_date === effectiveDate);
  const next = targets.find((t) => t.target_date === tomorrow);
  const profile = toProfile(row);
  return {
    available: true,
    study: {
      profile,
      today_target_minutes: today?.minutes ?? profile.daily_target_minutes,
      tomorrow_target_minutes: next?.minutes ?? profile.daily_target_minutes,
      today_is_override: !!today,
      tomorrow_is_override: !!next,
    },
  };
}

// ---------------------------------------------------------------- quick setup
export const quickSetupSchema = z.object({
  daily_hours: z.number().min(0.5, 'Pick at least half an hour.').max(16, 'That is more than 16 hours a day.'),
  exam_date: z
    .string()
    .refine(isValidDateStr, 'Invalid exam date.')
    .nullish()
    .transform((v) => v ?? null),
  subjects: z.array(z.string()).min(1, 'Pick at least one subject.').max(MAX_SUBJECTS * 2),
  display_name: z.string().trim().max(40).optional(),
  /** true = deliberately start a new sprint (retires the active one). Default: attach to the active one. */
  new_plan: z.boolean().optional(),
  /** First-run setup: also start the timer on the first chosen subject. */
  start_timer: z.boolean().optional(),
});

export const profileUpdateSchema = z.object({
  display_name: z.string().trim().min(1).max(40).optional(),
  show_live_status: z.boolean().optional(),
  subjects: z.array(z.string()).max(MAX_SUBJECTS * 2).optional(),
  exam_date: z.string().refine(isValidDateStr, 'Invalid exam date.').nullable().optional(),
  daily_hours: z.number().min(0).max(24).optional(),
});

function paletteColor(index: number): string {
  const PALETTE = ['#4ECDC4', '#45B7D1', '#FFA07A', '#BB8FCE', '#F7DC6F', '#52B788', '#FF8C94', '#85C1E2', '#F8B739'];
  return PALETTE[index % PALETTE.length];
}

/** Creates the subjects that have no category yet, in ONE insert (was one query per subject). */
async function ensureSubjectCategories(ctx: Ctx, subjects: string[]): Promise<void> {
  const existing = new Set((await listCategories(ctx)).map((c) => c.name.trim().toLowerCase()));
  const missing = subjects
    .map((name, i) => ({ name, color: paletteColor(i) }))
    .filter((s) => !existing.has(s.name.toLowerCase()));
  if (missing.length === 0) return;
  const res = await ctx.supabase.from('category').insert(missing.map((m) => ({ ...m, user_id: ctx.userId }))).select('id');
  if (res.error?.code === '23505') {
    // A parallel request created one of them: fall back to one by one (each tolerates duplicates).
    for (const m of missing) await createCategory(ctx, m);
    return;
  }
  unwrap('study.subjects', res);
}

/** The one commitment the quick setup creates: "study N hours a day", matching every subject. */
export function studyPlanCommitment(hours: number, subjects: string[]) {
  return {
    id: STUDY_PLAN_COMMITMENT_ID,
    habit: 'Study',
    target: Math.round(hours * 100) / 100,
    unit: 'hours' as const,
    frequency: 'daily' as const,
    category: 'Study',
    matchCategories: ['Study', 'Skill Development', ...subjects].slice(0, 40),
  };
}

/** Keeps the plan's study commitment in step with the subjects / default target. */
async function syncPlanCommitment(ctx: Ctx, profile: StudyProfile): Promise<void> {
  const challenge = (await getCurrentChallenge(ctx)) as ChallengeView | null;
  if (!challenge || challenge.state !== 'active') return;
  const commitments = challenge.commitments ?? [];
  const idx = commitments.findIndex((c) => c.id === STUDY_PLAN_COMMITMENT_ID);
  if (idx < 0) return;
  const next = [...commitments];
  const hours = profile.daily_target_minutes > 0 ? profile.daily_target_minutes / 60 : Number(commitments[idx].target) || 1;
  next[idx] = { ...commitments[idx], ...studyPlanCommitment(hours, profile.subjects) };
  unwrap(
    'study.syncCommitment',
    await ctx.supabase
      .from('challenges')
      .update({ commitments: next, updated_at: ctx.now.toISOString() })
      .eq('id', challenge.id)
      .eq('user_id', ctx.userId)
      .select('id')
      .maybeSingle()
  );
  try {
    await refreshMetrics(ctx);
  } catch {
    console.error('[study] metrics refresh failed after commitment sync');
  }
}

async function upsertProfile(ctx: Ctx, patch: Record<string, unknown>): Promise<StudyProfile> {
  const res = await ctx.supabase
    .from('study_profiles')
    .upsert({ user_id: ctx.userId, ...patch, updated_at: ctx.now.toISOString() }, { onConflict: 'user_id' })
    .select('display_name, subjects, daily_target_minutes, exam_date, show_live_status')
    .single();
  if (isMissingStudySchema(res.error)) {
    throw new ApiError(503, 'Study setup needs a database update first. Please try again later.', 'study_unavailable');
  }
  return toProfile(unwrap('study.upsert', res) as ProfileRow);
}

/**
 * One-screen setup: daily target + exam date + subjects. Creates the subject
 * categories and (if the user has no active plan, or asks for a new one) the default 100-day sprint.
 * With an active challenge it only attaches the profile to it: no second challenge is created.
 */
export async function quickSetup(
  ctx: Ctx,
  input: unknown
): Promise<{ profile: StudyProfile; challenge: ChallengeView | null; created_plan: boolean; timer_started: boolean }> {
  const parsed = quickSetupSchema.safeParse(input);
  if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message ?? 'Invalid setup.');
  const subjects = normalizeSubjects(parsed.data.subjects);
  if (subjects.length === 0) throw badRequest('Pick at least one subject.');

  const existing = await loadStudy(ctx, (await getEffectiveDate(ctx)).effectiveDate);
  const profile = await upsertProfile(ctx, {
    display_name: parsed.data.display_name || existing.study?.profile.display_name || '',
    subjects,
    daily_target_minutes: hoursToMinutes(parsed.data.daily_hours),
    exam_date: parsed.data.exam_date,
  });

  await ensureSubjectCategories(ctx, subjects);

  let challenge = (await getCurrentChallenge(ctx)) as ChallengeView | null;
  let created = false;
  if (!challenge || challenge.state !== 'active' || parsed.data.new_plan) {
    challenge = await createChallenge(ctx, {
      name: `${DEFAULT_PLAN_DAYS}-day study sprint`,
      duration_days: DEFAULT_PLAN_DAYS,
      commitments: [studyPlanCommitment(parsed.data.daily_hours, subjects)],
      success_threshold: 70,
    });
    created = true;
    try {
      await refreshMetrics(ctx);
    } catch {
      console.error('[study] metrics refresh failed after setup');
    }
  } else {
    await syncPlanCommitment(ctx, profile);
  }

  let timerStarted = false;
  if (parsed.data.start_timer) {
    const first = (await listCategories(ctx)).find((c) => c.name.trim().toLowerCase() === subjects[0].toLowerCase());
    if (first) {
      await startActiveTimer(ctx, {
        category_id: String(first.id),
        category_name: first.name,
        start_time: ctx.now.toISOString(),
      });
      timerStarted = true;
    }
  }
  if (!existing.study) trackEvent(ctx.supabase, 'setup_completed'); // the first time only
  return { profile, challenge, created_plan: created, timer_started: timerStarted };
}

export async function updateProfile(ctx: Ctx, input: unknown): Promise<StudyProfile> {
  const parsed = profileUpdateSchema.safeParse(input);
  if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message ?? 'Invalid settings.');
  const d = parsed.data;
  const patch: Record<string, unknown> = {};
  if (d.display_name !== undefined) patch.display_name = d.display_name;
  if (d.show_live_status !== undefined) patch.show_live_status = d.show_live_status;
  if (d.exam_date !== undefined) patch.exam_date = d.exam_date;
  if (d.daily_hours !== undefined) patch.daily_target_minutes = hoursToMinutes(d.daily_hours);
  let subjects: string[] | undefined;
  if (d.subjects !== undefined) {
    subjects = normalizeSubjects(d.subjects);
    patch.subjects = subjects;
  }
  const profile = await upsertProfile(ctx, patch);
  if (subjects) await ensureSubjectCategories(ctx, subjects);
  if (subjects || d.daily_hours !== undefined) await syncPlanCommitment(ctx, profile);
  return profile;
}

// ------------------------------------------------------------- day targets
export const dayTargetSchema = z.object({
  date: z.string().refine(isValidDateStr, 'Invalid date.'),
  hours: z.number().min(0).max(24),
  make_default: z.boolean().optional(),
});

/** Sets the target for one day ("today" or "tomorrow"); optionally also the default. */
export async function setDayTarget(ctx: Ctx, input: unknown): Promise<{ date: string; minutes: number }> {
  const parsed = dayTargetSchema.safeParse(input);
  if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message ?? 'Invalid target.');
  const { effectiveDate } = await getEffectiveDate(ctx);
  const { date, hours, make_default } = parsed.data;
  if (date < effectiveDate || date > addDays(effectiveDate, 7)) throw badRequest('That day is not allowed.');
  const minutes = hoursToMinutes(hours);

  const res = await ctx.supabase
    .from('study_day_targets')
    .upsert(
      { user_id: ctx.userId, target_date: date, minutes, updated_at: ctx.now.toISOString() },
      { onConflict: 'user_id,target_date' }
    )
    .select('minutes')
    .single();
  if (isMissingStudySchema(res.error)) {
    throw new ApiError(503, 'Targets need a database update first. Please try again later.', 'study_unavailable');
  }
  unwrap('study.setDayTarget', res);

  if (make_default) {
    const profile = await upsertProfile(ctx, { daily_target_minutes: minutes });
    await syncPlanCommitment(ctx, profile);
  }
  return { date, minutes };
}

