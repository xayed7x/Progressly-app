import 'server-only';
import { z } from 'zod';
import type { Ctx } from './context';
import { ApiError, badRequest, notFound, unwrap } from './errors';
import { refreshMetrics } from './metrics';

export interface CategoryRow {
  id: number;
  name: string;
  color: string;
  user_id: string;
}

const PALETTE = [
  '#FF6B6B', '#4ECDC4', '#45B7D1', '#FFA07A', '#98D8C8', '#F7DC6F', '#BB8FCE',
  '#85C1E2', '#F8B739', '#52B788', '#FF8C94', '#A8DADC', '#E63946',
];

const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Color must look like #RRGGBB.');
const nameSchema = z.string().trim().min(1, 'Category name is required.').max(50);

const createSchema = z.object({ name: nameSchema, color: colorSchema.optional() });
const updateSchema = z.object({ name: nameSchema.optional(), color: colorSchema.optional() });

export async function listCategories(ctx: Ctx): Promise<CategoryRow[]> {
  return (unwrap(
    'categories.list',
    await ctx.supabase.from('category').select('id, name, color, user_id').eq('user_id', ctx.userId).order('name')
  ) ?? []) as CategoryRow[];
}

/**
 * Throws unless the category exists AND belongs to the user. This is the
 * application-level guard; the RLS policy on loggedactivity is the backstop.
 */
export async function assertCategoryOwned(ctx: Ctx, categoryId: number): Promise<CategoryRow> {
  const row = unwrap(
    'categories.owned',
    await ctx.supabase
      .from('category')
      .select('id, name, color, user_id')
      .eq('id', categoryId)
      .eq('user_id', ctx.userId)
      .maybeSingle()
  ) as CategoryRow | null;
  if (!row) throw badRequest('That category does not exist.');
  return row;
}

export async function createCategory(ctx: Ctx, input: unknown): Promise<CategoryRow> {
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message ?? 'Invalid category.');
  const { name, color } = parsed.data;

  // Case-insensitive duplicate check, done in code so `%`/`_` in a name are literal.
  const existing = (await listCategories(ctx)).find(
    (c) => c.name.trim().toLowerCase() === name.toLowerCase()
  );
  if (existing) return existing;

  const result = await ctx.supabase
    .from('category')
    .insert({
      user_id: ctx.userId,
      name,
      color: color ?? PALETTE[Math.floor(Math.random() * PALETTE.length)],
    })
    .select('id, name, color, user_id')
    .single();

  if (result.error?.code === '23505') {
    // Lost a race with a parallel request: return the winner.
    const winner = (await listCategories(ctx)).find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (winner) return winner;
  }
  return unwrap('categories.create', result) as CategoryRow;
}

export async function updateCategory(ctx: Ctx, categoryId: number, input: unknown): Promise<CategoryRow> {
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message ?? 'Invalid category.');
  const patch: Record<string, string> = {};
  if (parsed.data.name !== undefined) patch.name = parsed.data.name;
  if (parsed.data.color !== undefined) patch.color = parsed.data.color;
  if (Object.keys(patch).length === 0) return assertCategoryOwned(ctx, categoryId);

  const result = await ctx.supabase
    .from('category')
    .update(patch)
    .eq('id', categoryId)
    .eq('user_id', ctx.userId)
    .select('id, name, color, user_id')
    .maybeSingle();
  if (result.error?.code === '23505') {
    throw new ApiError(409, 'You already have a category with that name.', 'conflict');
  }
  const row = unwrap('categories.update', result) as CategoryRow | null;
  if (!row) throw notFound('Category not found.');

  // Commitments match categories by name, so progress may change.
  if (patch.name) await refreshMetrics(ctx);
  return row;
}

/** Deleting a category keeps its activities (they become "Uncategorized"). */
export async function deleteCategory(ctx: Ctx, categoryId: number): Promise<void> {
  await assertCategoryOwned(ctx, categoryId);

  // The FK has no ON DELETE action, so detach references first.
  unwrap(
    'categories.detach-activities',
    await ctx.supabase
      .from('loggedactivity')
      .update({ category_id: null })
      .eq('category_id', categoryId)
      .eq('user_id', ctx.userId)
      .select('id')
  );
  unwrap(
    'categories.detach-presets',
    await ctx.supabase
      .from('activity_presets')
      .update({ category_id: null })
      .eq('category_id', categoryId)
      .eq('user_id', ctx.userId)
      .select('id')
  );
  unwrap(
    'categories.delete',
    await ctx.supabase.from('category').delete().eq('id', categoryId).eq('user_id', ctx.userId).select('id')
  );
  await refreshMetrics(ctx);
}
