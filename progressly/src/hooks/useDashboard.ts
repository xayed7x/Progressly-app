'use client';

import useSWR from 'swr';
import { fetcher, apiFetch } from '@/lib/fetcher';
import type {
  ActivityDto,
  ChallengeView,
  CreateChallengeInput,
  DashboardPayload,
} from '@/lib/types';

/**
 * The dashboard's single data source: GET /api/dashboard (last 60 days of
 * activities, categories, challenge + stats, effective date, timezone).
 */
export function useDashboard() {
  return useSWR<DashboardPayload>('/api/dashboard', fetcher, {
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    dedupingInterval: 1000,
  });
}

/** Activities of one day that is older than the dashboard's 60-day window. */
export function useActivitiesForDate(date: string | null, enabled: boolean) {
  return useSWR<ActivityDto[]>(
    enabled && date ? `/api/activities?date=${date}` : null,
    fetcher
  );
}

/** Creates a challenge on the server (it computes start/end dates). */
export function createChallengeRequest(input: CreateChallengeInput): Promise<ChallengeView> {
  return apiFetch<ChallengeView>('/api/challenges', {
    method: 'POST',
    body: JSON.stringify({
      name: input.name,
      duration_days: input.duration_days,
      commitments: input.commitments,
      identity_statement: input.identity_statement,
      why_statement: input.why_statement,
      obstacle_prediction: input.obstacle_prediction,
      success_threshold: input.success_threshold,
    }),
  });
}
