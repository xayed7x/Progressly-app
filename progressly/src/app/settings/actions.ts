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
import * as challenges from "@/server/challenges";
import { refreshMetrics } from "@/server/metrics";

function refresh(...paths: string[]) {
  for (const p of paths) revalidatePath(p);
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
