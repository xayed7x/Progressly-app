/** Pure buddy helpers shared by server and client. */
import type { BuddySummary } from '@/lib/types';

/** Invite codes: 6 chars, no I/L/O/0/1 (matches migrations/006). */
export const INVITE_CODE_RE = /^[A-Z2-9]{6}$/;

export function normalizeInviteCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

/** Accepts a bare code, or a whole pasted invite link, and returns a valid code or null. */
export function parseInviteInput(input: string): string | null {
  const trimmed = input.trim();
  const fromLink = /\/invite\/([A-Za-z0-9]{6})(?:[/?#]|$)/.exec(trimmed);
  const candidate = (fromLink ? fromLink[1] : trimmed).toUpperCase().replace(/[\s-]/g, '');
  return INVITE_CODE_RE.test(candidate) ? candidate : null;
}

/**
 * The ONLY shape that may reach the browser for a buddy. Anything else the database
 * might return (now or after a future change) is dropped here.
 */
export function toBuddySummary(row: Record<string, unknown>): BuddySummary {
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const strArr = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  return {
    buddy_id: String(row.buddy_id ?? ''),
    display_name: typeof row.display_name === 'string' && row.display_name ? row.display_name : 'Buddy',
    studied_minutes: num(row.studied_minutes),
    target_minutes: num(row.target_minutes),
    is_live: row.is_live === true,
    live_subject: row.is_live === true && typeof row.live_subject === 'string' ? row.live_subject : null,
    live_since: row.is_live === true && typeof row.live_since === 'string' ? row.live_since : null,
    subjects_today: strArr(row.subjects_today),
    room_ids: strArr(row.room_ids),
  };
}

export interface ShareLinks {
  url: string;
  whatsapp: string;
  facebook: string;
  text: string;
}

/** Message + deep links for the share button. `url` is the public invite page. */
export function buildShareLinks(inviteUrl: string, dayNumber: number | null, studiedLabel: string): ShareLinks {
  const text =
    dayNumber !== null
      ? `Day ${dayNumber} - ${studiedLabel} studied. Study with me on Progressly: ${inviteUrl}`
      : `I'm tracking my study time on Progressly. Study with me: ${inviteUrl}`;
  return {
    url: inviteUrl,
    text,
    whatsapp: `https://wa.me/?text=${encodeURIComponent(text)}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(inviteUrl)}`,
  };
}

/** Only same-site invite links may be used as a post-login destination (no open redirect). */
export function safeNextPath(value: string | undefined): string | null {
  if (!value) return null;
  let path: string;
  try {
    path = decodeURIComponent(value);
  } catch {
    return null;
  }
  return /^\/invite\/[A-Za-z0-9]{6}$/.test(path) ? path : null;
}
