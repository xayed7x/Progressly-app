"use server";

/**
 * Server actions for the Settings + Onboarding screens.
 * Every action runs on the server with the signed-in user's session
 * (Row Level Security applies). Return shapes are unchanged from the old
 * FastAPI-backed version so the pages keep working.
 */
import { revalidatePath } from "next/cache";
import { action, } from "@/server/route";
import { getContext } from "@/server/context";
import * as categories from "@/server/categories";
import * as goalsTargets from "@/server/goals-targets";
import * as challenges from "@/server/challenges";
import { refreshMetrics } from "@/server/metrics";

function refresh(...paths: string[]) {
  for (const p of paths) revalidatePath(p);
}

// ==================== CATEGORIES ====================

export async function getCategories() {
  const ctx = await getContext();
  if (!ctx) return [];
  try {
    return await categories.listCategories(ctx);
  } catch {
    return [];
  }
}

export async function createCategory(name: string, color: string) {
  const result = await action((ctx) => categories.createCategory(ctx, { name, color }));
  if (result.success) refresh("/settings", "/dashboard");
  return result;
}

export async function updateCategory(categoryId: number, name: string, color: string) {
  const result = await action((ctx) => categories.updateCategory(ctx, categoryId, { name, color }));
  if (result.success) refresh("/settings", "/dashboard");
  return result;
}

export async function deleteCategory(categoryId: number) {
  const result = await action((ctx) => categories.deleteCategory(ctx, categoryId));
  if (result.success) refresh("/settings", "/dashboard");
  return result;
}

// ==================== GOALS ====================

export async function getGoals() {
  const ctx = await getContext();
  if (!ctx) return [];
  try {
    return await goalsTargets.listGoals(ctx);
  } catch {
    return [];
  }
}

export async function createGoal(content: string) {
  const result = await action((ctx) => goalsTargets.createGoal(ctx, { content }));
  if (result.success) refresh("/settings");
  return result;
}

export async function updateGoal(goalId: number, content: string) {
  const result = await action((ctx) => goalsTargets.updateGoal(ctx, goalId, { content }));
  if (result.success) refresh("/settings");
  return result;
}

export async function deleteGoal(goalId: number) {
  const result = await action((ctx) => goalsTargets.deleteGoal(ctx, goalId));
  if (result.success) refresh("/settings");
  return result;
}

// ==================== DAILY TARGETS ====================

export async function getDailyTargets() {
  const ctx = await getContext();
  if (!ctx) return [];
  try {
    return await goalsTargets.listTargets(ctx);
  } catch {
    return [];
  }
}

export async function saveDailyTarget(categoryName: string, targetHours: number) {
  const result = await action((ctx) =>
    goalsTargets.saveTarget(ctx, { category_name: categoryName, target_hours: targetHours })
  );
  if (result.success) refresh("/settings");
  return result;
}

export async function deleteDailyTarget(targetId: number) {
  const result = await action((ctx) => goalsTargets.deleteTarget(ctx, targetId));
  if (result.success) refresh("/settings");
  return result;
}

// ==================== CHALLENGES ====================

/**
 * The challenge to show in Settings: the active one, or the just-completed one
 * (`state: "completed"`) so the screen can offer "start a new one".
 */
export async function getActiveChallenge() {
  const ctx = await getContext();
  if (!ctx) return null;
  try {
    return await challenges.getCurrentChallenge(ctx);
  } catch {
    return null;
  }
}

export async function updateChallenge(
  challengeId: string,
  updates: { name?: string; commitments?: unknown[] }
) {
  const result = await action(async (ctx) => {
    const updated = await challenges.updateChallenge(ctx, challengeId, updates);
    // Commitments may have changed -> past days are re-evaluated.
    if (updates.commitments) await refreshMetrics(ctx);
    return updated;
  });
  if (result.success) refresh("/settings", "/dashboard");
  return result;
}

export async function abandonChallenge(challengeId: string) {
  const result = await action((ctx) => challenges.abandonChallenge(ctx, challengeId));
  if (result.success) refresh("/settings", "/dashboard");
  return result;
}
