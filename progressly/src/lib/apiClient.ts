import { apiFetch } from "./fetcher";
import type { ActivityDto, DailySummaryItem } from "./types";

/** Daily summary for an effective date (YYYY-MM-DD, the user's wake-to-wake day). */
export async function getDailySummary(date: string): Promise<DailySummaryItem[]> {
  const res = await apiFetch<{ items: DailySummaryItem[] }>(`/api/summary/daily/${date}`);
  return res.items;
}

/** Updates an existing activity (the server verifies ownership of activity AND category). */
export function updateActivity(
  activityId: number,
  updateData: {
    activity_name: string;
    start_time: string;
    end_time: string;
    category_id: number;
  }
): Promise<ActivityDto> {
  return apiFetch<ActivityDto>(`/api/activities/${activityId}`, {
    method: "PUT",
    body: JSON.stringify(updateData),
  });
}
