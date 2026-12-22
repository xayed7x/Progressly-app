'use client';

import useSWR from 'swr';
import { apiFetch, fetcher } from '@/lib/fetcher';
import type { WeeklyRanking } from '@/lib/ranking';
import type {
  AcceptInviteStatus,
  BuddiesPayload,
  ChallengeView,
  StudyProfile,
} from '@/lib/types';

/** Buddies' bars. Refreshes every 60s while the tab is visible (paused when hidden, refetched on return) so "studying now" stays fresh. */
export function useBuddies(enabled = true) {
  return useSWR<BuddiesPayload>(enabled ? '/api/buddies' : null, fetcher, {
    refreshInterval: 60_000,
    refreshWhenHidden: false,
    revalidateOnFocus: true,
    dedupingInterval: 5_000,
  });
}

/** This week's ranking of me + buddies. Only fetched when there is at least one buddy. */
export function useWeeklyRanking(enabled = true) {
  return useSWR<WeeklyRanking>(enabled ? '/api/buddies/ranking' : null, fetcher, {
    refreshInterval: 120_000,
    refreshWhenHidden: false,
    revalidateOnFocus: true,
    dedupingInterval: 10_000,
  });
}

export interface QuickSetupInput {
  daily_hours: number;
  exam_date: string | null;
  subjects: string[];
  display_name?: string;
  /** Start a fresh sprint even if one is active (Settings > Start a new sprint). */
  new_plan?: boolean;
  /** First-run setup: also start the timer on the first subject. */
  start_timer?: boolean;
}

export const QUICK_SETUP_TIMEOUT_MS = 25_000;

/** Never hangs: a stuck request becomes an error the sheet can show. */
export async function quickSetupRequest(input: QuickSetupInput) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), QUICK_SETUP_TIMEOUT_MS);
  try {
    return await apiFetch<{
      profile: StudyProfile;
      challenge: ChallengeView | null;
      created_plan: boolean;
      timer_started?: boolean;
    }>('/api/study/setup', { method: 'POST', body: JSON.stringify(input), signal: controller.signal });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') {
      throw new Error('Saving is taking too long. Check your connection and try again.');
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export const updateStudyProfile = (patch: Partial<Omit<StudyProfile, 'daily_target_minutes'>> & { daily_hours?: number }) =>
  apiFetch<StudyProfile>('/api/study/profile', { method: 'PUT', body: JSON.stringify(patch) });

export const setDayTargetRequest = (date: string, hours: number, makeDefault = false) =>
  apiFetch<{ date: string; minutes: number }>('/api/study/target', {
    method: 'PUT',
    body: JSON.stringify({ date, hours, make_default: makeDefault }),
  });

export const createInviteRequest = (roomId?: string) =>
  apiFetch<{ code: string }>('/api/buddies/invite', {
    method: 'POST',
    body: JSON.stringify(roomId ? { room_id: roomId } : {}),
  });

export const acceptInviteRequest = (code: string) =>
  apiFetch<{ status: AcceptInviteStatus; inviter_name: string | null; room_id: string | null }>(
    '/api/buddies/accept',
    { method: 'POST', body: JSON.stringify({ code }) }
  );

export const removeBuddyRequest = (id: string) => apiFetch(`/api/buddies/${id}`, { method: 'DELETE' });
export const createRoomRequest = (name: string) =>
  apiFetch<{ room_id: string; code: string }>('/api/buddies/rooms', { method: 'POST', body: JSON.stringify({ name }) });
export const leaveRoomRequest = (id: string) => apiFetch(`/api/buddies/rooms/${id}`, { method: 'DELETE' });

export const ACCEPT_MESSAGES: Record<AcceptInviteStatus, string> = {
  connected: "You're connected! Their progress now shows on your home screen.",
  already: "You're already connected.",
  room_joined: 'You joined the study room.',
  room_full: 'That study room is full (6 people).',
  buddy_limit: 'One of you has reached the buddy limit (20).',
  self: "That's your own invite code. Send it to a friend instead.",
  invalid: "That code doesn't work. Check it, or ask for a new one.",
  rate_limited: 'Too many wrong codes. Try again in an hour.',
};
