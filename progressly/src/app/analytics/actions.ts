"use server";

/** Analytics are computed on the server, by study day, in the user's timezone (src/server/analytics.ts). */
import { action } from "@/server/route";
import * as analytics from "@/server/analytics";

export async function getStudyAnalytics() {
  return action((ctx) => analytics.getStudyAnalytics(ctx));
}
