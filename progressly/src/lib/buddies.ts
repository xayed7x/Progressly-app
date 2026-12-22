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
    display_name: isReadableName(row.display_name as string) ? (row.display_name as string).trim() : 'Buddy',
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

/** The inviter's first name when it is plain Latin (the share card and invite page cannot render Bangla glyphs reliably). */
export function latinFirstName(name: string | null | undefined): string {
  const first = (name ?? '').trim().split(/\s+/)[0] ?? '';
  return /^[A-Za-z][A-Za-z.'-]{0,23}$/.test(first) ? first : '';
}

/** Full invite link with the context the invite page shows (who, day, minutes today). */
export function buildInviteUrl(
  origin: string,
  code: string,
  opts: { dayNumber: number | null; studiedMinutes: number; firstName?: string | null }
): string {
  const params = new URLSearchParams();
  if (opts.dayNumber !== null) params.set('d', String(opts.dayNumber));
  params.set('m', String(Math.max(0, Math.round(opts.studiedMinutes))));
  const n = latinFirstName(opts.firstName);
  if (n) params.set('n', n);
  return `${origin}/invite/${code}?${params.toString()}`;
}

/** Reads the optional d/m/n params of an invite link, dropping anything malformed. */
export function parseInviteContext(q: { d?: string; m?: string; n?: string }): {
  name: string;
  minutes: number | null;
  day: number | null;
} {
  const int = (v: string | undefined, max: number) => {
    const x = Number(v);
    return v !== undefined && /^\d{1,5}$/.test(v) && x >= 0 && x <= max ? x : null;
  };
  return { name: latinFirstName(q.n), minutes: int(q.m, 1440), day: int(q.d, 365) };
}

/** Ids of buddies the user has not seen before. `known === null` = first visit: nobody is "new". */
export function newBuddyNames(
  known: readonly string[] | null,
  current: readonly { buddy_id: string; display_name: string }[]
): string[] {
  if (known === null) return [];
  const seen = new Set(known);
  return current.filter((b) => !seen.has(b.buddy_id)).map((b) => b.display_name);
}

/** Names the app fonts can draw: Latin + Bengali letters, digits, punctuation, marks. Anything else shows as boxes. */
const READABLE_NAME = /^[\p{Script=Latin}\p{Script=Bengali}\p{N}\p{P}\p{M}\p{Zs}]+$/u;

export function isReadableName(name: string | null | undefined): name is string {
  const n = (name ?? '').trim();
  return n.length > 0 && READABLE_NAME.test(n) && /\p{L}/u.test(n);
}

export function firstWord(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
}

/** What to call someone: their saved name if readable, else the Google account's first name, else null. */
export function resolveDisplayName(saved: string | null | undefined, googleName: string | null | undefined): string | null {
  if (isReadableName(saved)) return saved.trim();
  if (isReadableName(googleName)) return firstWord(googleName);
  return null;
}

/** Minutes a buddy has been live since `liveSince` (0 when not live or the timestamp is bad). */
export function liveElapsedMinutes(liveSince: string | null, nowMs: number): number {
  if (!liveSince) return 0;
  const t = Date.parse(liveSince);
  return Number.isFinite(t) ? Math.max(0, Math.floor((nowMs - t) / 60000)) : 0;
}

/** Live first, then most minutes today (including the running session), then name. */
export function sortBuddies(list: readonly BuddySummary[], nowMs: number): BuddySummary[] {
  const total = (b: BuddySummary) => b.studied_minutes + (b.is_live ? liveElapsedMinutes(b.live_since, nowMs) : 0);
  return [...list].sort(
    (a, b) => Number(b.is_live) - Number(a.is_live) || total(b) - total(a) || a.display_name.localeCompare(b.display_name)
  );
}
