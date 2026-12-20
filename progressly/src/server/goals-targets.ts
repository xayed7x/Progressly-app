import 'server-only';
import { z } from 'zod';
import type { Ctx } from './context';
import { badRequest, notFound, unwrap, unwrapRequired } from './errors';

// ---------------------------------------------------------------- goals
export interface GoalRow {
  id: number;
  content: string;
  user_id: string;
  created_at: string;
}

const goalSchema = z.object({ content: z.string().trim().min(1, 'Goal cannot be empty.').max(500) });

export async function listGoals(ctx: Ctx): Promise<GoalRow[]> {
  return (unwrap(
    'goals.list',
    await ctx.supabase.from('goal').select('*').eq('user_id', ctx.userId).order('id', { ascending: true })
  ) ?? []) as GoalRow[];
}

export async function createGoal(ctx: Ctx, input: unknown): Promise<GoalRow> {
  const parsed = goalSchema.safeParse(input);
  if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message ?? 'Invalid goal.');
  return unwrapRequired(
    'goals.create',
    await ctx.supabase
      .from('goal')
      .insert({ user_id: ctx.userId, content: parsed.data.content })
      .select('*')
      .single()
  ) as GoalRow;
}

export async function updateGoal(ctx: Ctx, id: number, input: unknown): Promise<GoalRow> {
  const parsed = goalSchema.safeParse(input);
  if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message ?? 'Invalid goal.');
  const row = unwrap(
    'goals.update',
    await ctx.supabase
      .from('goal')
      .update({ content: parsed.data.content })
      .eq('id', id)
      .eq('user_id', ctx.userId)
      .select('*')
      .maybeSingle()
  ) as GoalRow | null;
  if (!row) throw notFound('Goal not found.');
  return row;
}

export async function deleteGoal(ctx: Ctx, id: number): Promise<void> {
  const row = unwrap(
    'goals.delete',
    await ctx.supabase.from('goal').delete().eq('id', id).eq('user_id', ctx.userId).select('id').maybeSingle()
  );
  if (!row) throw notFound('Goal not found.');
}

// -------------------------------------------------------------- targets
export interface TargetRow {
  id: number;
  user_id: string;
  category_name: string;
  target_hours: number;
}

const targetSchema = z.object({
  category_name: z.string().trim().min(1).max(60),
  target_hours: z.number().min(0).max(24),
});

export async function listTargets(ctx: Ctx): Promise<TargetRow[]> {
  return (unwrap(
    'targets.list',
    await ctx.supabase.from('dailytarget').select('*').eq('user_id', ctx.userId).order('id', { ascending: true })
  ) ?? []) as TargetRow[];
}

/** Create-or-update the target for a category (one target per category). */
export async function saveTarget(ctx: Ctx, input: unknown): Promise<TargetRow> {
  const parsed = targetSchema.safeParse(input);
  if (!parsed.success) throw badRequest('Target must be between 0 and 24 hours.');
  const { category_name, target_hours } = parsed.data;

  const existing = unwrap(
    'targets.find',
    await ctx.supabase
      .from('dailytarget')
      .select('id')
      .eq('user_id', ctx.userId)
      .eq('category_name', category_name)
      .limit(1)
  ) as { id: number }[] | null;

  if (existing && existing.length > 0) {
    return unwrapRequired(
      'targets.update',
      await ctx.supabase
        .from('dailytarget')
        .update({ target_hours })
        .eq('id', existing[0].id)
        .eq('user_id', ctx.userId)
        .select('*')
        .single()
    ) as TargetRow;
  }
  return unwrapRequired(
    'targets.create',
    await ctx.supabase
      .from('dailytarget')
      .insert({ user_id: ctx.userId, category_name, target_hours })
      .select('*')
      .single()
  ) as TargetRow;
}

export async function deleteTarget(ctx: Ctx, id: number): Promise<void> {
  const row = unwrap(
    'targets.delete',
    await ctx.supabase.from('dailytarget').delete().eq('id', id).eq('user_id', ctx.userId).select('id').maybeSingle()
  );
  if (!row) throw notFound('Target not found.');
}
