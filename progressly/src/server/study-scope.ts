import 'server-only';
import type { Ctx } from './context';
import { badRequest } from './errors';
import { listCategories, type CategoryRow } from './categories';
import { isMissingStudySchema } from './study-errors';
import { isStudyCategory } from '@/lib/study';

/**
 * Progressly is a study app: only categories that are one of the user's study subjects
 * (or a legacy "Study" category) are ever shown or counted. Old rows of other categories stay
 * in the database untouched; they are simply outside this scope.
 */
export interface StudyScope {
  subjects: string[];
  /** The user's categories that count as studying, by id. */
  categories: Map<number, CategoryRow>;
}

export async function loadStudyScope(ctx: Ctx): Promise<StudyScope> {
  const [cats, profile] = await Promise.all([
    listCategories(ctx),
    ctx.supabase.from('study_profiles').select('subjects').eq('user_id', ctx.userId).maybeSingle(),
  ]);
  const subjects =
    profile.error && isMissingStudySchema(profile.error) ? [] : (((profile.data?.subjects as string[] | null) ?? []) as string[]);
  const categories = new Map<number, CategoryRow>();
  for (const c of cats) if (isStudyCategory(c.name, subjects)) categories.set(c.id, c);
  return { subjects, categories };
}

/** A session must be "study on one of my subjects". */
export function assertStudyCategory(scope: StudyScope, categoryId: number | null | undefined): CategoryRow {
  const cat = categoryId ? scope.categories.get(categoryId) : undefined;
  if (!cat) throw badRequest('Pick one of your study subjects.');
  return cat;
}
