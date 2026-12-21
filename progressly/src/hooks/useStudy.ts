'use client';

import useSWR from 'swr';
import { apiFetch, fetcher } from '@/lib/fetcher';
import type {
  AcceptInviteStatus,
  BuddiesPayload,
  ChallengeView,
  StudyProfile,
} from '@/lib/types';

/** Buddies' bars. Refreshes every 30s while the tab is visible so "studying now" stays fresh. */
export function useBuddies(enabled = true) {
  return useSWR<BuddiesPayload>(enabled ? '/api/buddies' : null, fetcher, {
    refreshInterval: 30_000,
    refreshWhenHidden: false,
    revalidateOnFocus: true,
    dedupingInterval: 5_000,
  });
}

export interface QuickSetupInput {
  daily_hours: number;
  exam_date: string | null;
  subjects: string[];
  display_name?: string;
  /** Start a fresh sprint even if one is active (Settings > Start a new sprint). */
  new_plan?: boolean;
}

export const quickSetupRequest = (input: QuickSetupInput) =>
  apiFetch<{ profile: StudyProfile; challenge: ChallengeView | null; created_plan: boolean }>('/api/study/setup', {
    method: 'POST',
    body: JSON.stringify(input),
  });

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
