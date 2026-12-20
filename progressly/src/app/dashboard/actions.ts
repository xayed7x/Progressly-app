"use server";

import { action } from "@/server/route";
import { createGoal as createGoalRecord } from "@/server/goals-targets";

export async function createGoal(formData: FormData) {
  return action((ctx) => createGoalRecord(ctx, { content: String(formData.get("goal") ?? "") }));
}
