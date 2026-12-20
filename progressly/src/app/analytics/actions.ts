"use server";

/**
 * Analytics are computed on the server, by effective_date, in the user's
 * timezone (see src/server/analytics.ts).
 */
import { action } from "@/server/route";
import * as analytics from "@/server/analytics";

export async function getAnalyticsOverview() {
  return action((ctx) => analytics.getAnalyticsOverview(ctx));
}

export async function getTrendsData(days: number = 30) {
  return action((ctx) => analytics.getTrendsData(ctx, days));
}

export async function getComparisonData() {
  return action((ctx) => analytics.getComparisonData(ctx));
}

export async function getDailyHistory() {
  const result = await action((ctx) => analytics.getDailyHistory(ctx));
  if (!result.success) return result;
  return { success: true as const, data: result.data.data, challenge: result.data.challenge };
}
