"use server";

import { revalidatePath } from "next/cache";
import { action } from "@/server/route";
import { createActivity, deleteActivity as deleteActivityRecord } from "@/server/activities";

/**
 * Logs an activity for `target_date` (the day the user is viewing/logging into).
 * The server validates the date, the times and that the category belongs to the user.
 */
export async function logActivity(formData: FormData, target_date: string) {
  const categoryRaw = formData.get("category_id");
  const name = formData.get("activity_name");
  const start = formData.get("start_time");
  const end = formData.get("end_time");

  if (!start || !end || !categoryRaw) {
    return { success: false as const, error: "All fields are required." };
  }

  const result = await action((ctx) =>
    createActivity(ctx, {
      activity_name: name ? String(name) : undefined,
      start_time: String(start),
      end_time: String(end),
      category_id: Number(categoryRaw),
      target_date,
    })
  );
  if (result.success) revalidatePath("/dashboard");
  return result;
}

export async function deleteActivity(activityId: number) {
  const result = await action((ctx) => deleteActivityRecord(ctx, activityId));
  if (result.success) revalidatePath("/dashboard");
  return result;
}
