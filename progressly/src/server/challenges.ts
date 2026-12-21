import 'server-only';
import { z } from 'zod';
import type { Ctx } from './context';
import { badRequest, notFound, unwrap, unwrapRequired } from './errors';
import { todayInTimeZone } from '@/lib/time';
import { getChallengeProgress, challengeEndDate, shouldAutoComplete } from '@/lib/challenge';
import type { Challenge, ChallengeView } from '@/lib/types';
import { getEffectiveDate } from './effective-date';

const commitmentSchema = z.object({
  id: z.string().min(1).max(64),
  habit: z.string().trim().min(1).max(100),
  target: z.union([z.number().positive().max(24 * 60), z.literal('complete')]),
  unit: z.union([z.literal('hours'), z.literal('minutes'), z.null()]).default(null),
  frequency: z.union([z.literal('daily'), z.literal('weekly')]).default('daily'),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  category: z.string().trim().min(1).max(60),
  categoryId: z.number().int().positive().optional(),
  matchCategories: z.array(z.string().trim().min(1).max(60)).max(40).optional(),
});

const optionalText = z
  .string()
  .trim()
  .max(500)
  .nullish()
  .transform((v) => (v ? v : null));

export const createChallengeSchema = z.object({
  name: z.string().trim().min(1, 'Give your challenge a name.').max(100),
  duration_days: z.number().int().min(1).max(365).default(100),
  commitments: z.array(commitmentSchema).min(1, 'Add at least one commitment.').max(20),
  identity_statement: optionalText,
  why_statement: optionalText,
  obstacle_prediction: optionalText,
  success_threshold: z.number().min(1).max(100).default(70),
});

export const updateChallengeSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  commitments: z.array(commitmentSchema).min(1).max(20).optional(),
});

/** Decorates a stored challenge with its server-computed state and capped day number. */
export function toChallengeView(challenge: Challenge, today: string): ChallengeView {
  const progress = getChallengeProgress(challenge, today);
  return {
    ...challenge,
    state: challenge.status === 'completed' || progress.isComplete ? 'completed' : 'active',
    progress,
  };
}

/**
 * The challenge the dashboard should show:
 *  - the newest ACTIVE one; if its time is up it is flipped to "completed" first;
 *  - else the newest challenge overall if it is "completed" (-> "start a new one" state);
 *  - else null.
 */
export async function getCurrentChallenge(ctx: Ctx, asOf?: string): Promise<ChallengeView | null> {
  // "Today" for challenge purposes is the day the user is LIVING (wake-to-wake),
  // so a night owl is not told their challenge ended at 00:01 of the last day.
  const today = asOf ?? (await getEffectiveDate(ctx)).effectiveDate;
  const rows =
    unwrap(
      'challenge.recent',
      await ctx.supabase
        .from('challenges')
        .select('*')
        .eq('user_id', ctx.userId)
        .order('created_at', { ascending: false })
        .limit(5)
    ) ?? [];

  const challenges = rows as Challenge[];
  const active = challenges.find((c) => c.status === 'active');

  if (active) {
    if (shouldAutoComplete(active, today)) {
      const completed = unwrapRequired(
        'challenge.autocomplete',
        await ctx.supabase
          .from('challenges')
          .update({ status: 'completed', updated_at: ctx.now.toISOString() })
          .eq('id', active.id)
          .eq('user_id', ctx.userId)
          .select('*')
          .single()
      ) as Challenge;
      return toChallengeView(completed, today);
    }
    return toChallengeView(active, today);
  }

  const newest = challenges[0];
  if (newest && newest.status === 'completed') return toChallengeView(newest, today);
  return null;
}

/** Only the active (not completed) challenge, or null. */
export async function getActiveChallenge(ctx: Ctx, asOf?: string): Promise<ChallengeView | null> {
  const current = await getCurrentChallenge(ctx, asOf);
  return current && current.status === 'active' ? current : null;
}

export async function createChallenge(ctx: Ctx, input: unknown): Promise<ChallengeView> {
  const parsed = createChallengeSchema.safeParse(input);
  if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message ?? 'Invalid challenge.');
  const data = parsed.data;

  // Day 1 is the day the user is living NOW (not the client's UTC date).
  const { effectiveDate, today } = await getEffectiveDate(ctx);
  const start = effectiveDate;

  const created = unwrapRequired(
    'challenge.create',
    await ctx.supabase
      .from('challenges')
      .insert({
        user_id: ctx.userId,
        name: data.name,
        start_date: start,
        end_date: challengeEndDate(start, data.duration_days),
        duration_days: data.duration_days,
        commitments: data.commitments,
        identity_statement: data.identity_statement,
        why_statement: data.why_statement,
        obstacle_prediction: data.obstacle_prediction,
        success_threshold: data.success_threshold,
        status: 'active',
      })
      .select('*')
      .single()
  ) as Challenge;

  // Only after the new one exists, retire the previous active challenge(s).
  unwrap(
    'challenge.abandon-previous',
    await ctx.supabase
      .from('challenges')
      .update({ status: 'abandoned', updated_at: ctx.now.toISOString() })
      .eq('user_id', ctx.userId)
      .eq('status', 'active')
      .neq('id', created.id)
  );

  return toChallengeView(created, today);
}

export async function updateChallenge(ctx: Ctx, challengeId: string, input: unknown): Promise<ChallengeView> {
  const parsed = updateChallengeSchema.safeParse(input);
  if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message ?? 'Invalid challenge.');
  const patch: Record<string, unknown> = { updated_at: ctx.now.toISOString() };
  if (parsed.data.name !== undefined) patch.name = parsed.data.name;
  if (parsed.data.commitments !== undefined) patch.commitments = parsed.data.commitments;

  const updated = unwrap(
    'challenge.update',
    await ctx.supabase
      .from('challenges')
      .update(patch)
      .eq('id', challengeId)
      .eq('user_id', ctx.userId)
      .select('*')
      .maybeSingle()
  ) as Challenge | null;
  if (!updated) throw notFound('Challenge not found.');
  return toChallengeView(updated, todayInTimeZone(ctx.timeZone, ctx.now));
}

export async function abandonChallenge(ctx: Ctx, challengeId: string): Promise<void> {
  const updated = unwrap(
    'challenge.abandon',
    await ctx.supabase
      .from('challenges')
      .update({ status: 'abandoned', updated_at: ctx.now.toISOString() })
      .eq('id', challengeId)
      .eq('user_id', ctx.userId)
      .select('id')
      .maybeSingle()
  );
  if (!updated) throw notFound('Challenge not found.');
}

export async function deleteChallenge(ctx: Ctx, challengeId: string): Promise<void> {
  const deleted = unwrap(
    'challenge.delete',
    await ctx.supabase
      .from('challenges')
      .delete()
      .eq('id', challengeId)
      .eq('user_id', ctx.userId)
      .select('id')
      .maybeSingle()
  );
  if (!deleted) throw notFound('Challenge not found.');
}

/**
 * The newest non-abandoned challenge (active OR completed). Metrics keep being
 * maintained for it, so editing an old activity of a just-finished challenge
 * still updates its history.
 */
export async function getLatestTrackedChallenge(ctx: Ctx): Promise<Challenge | null> {
  const rows = unwrap(
    'challenge.latestTracked',
    await ctx.supabase
      .from('challenges')
      .select('*')
      .eq('user_id', ctx.userId)
      .in('status', ['active', 'completed'])
      .order('created_at', { ascending: false })
      .limit(1)
  ) as Challenge[] | null;
  return rows && rows.length > 0 ? rows[0] : null;
}

/** Loads one of the user's challenges by id (null if it isn't theirs). */
export async function getChallengeById(ctx: Ctx, challengeId: string): Promise<Challenge | null> {
  return (unwrap(
    'challenge.byId',
    await ctx.supabase
      .from('challenges')
      .select('*')
      .eq('id', challengeId)
      .eq('user_id', ctx.userId)
      .maybeSingle()
  ) ?? null) as Challenge | null;
}
