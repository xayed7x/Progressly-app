import 'server-only';
import { z } from 'zod';
import { after } from 'next/server';
import { isPushConfigured, listBuddyIds, notifyInviterJoined } from './push';
import type { Ctx } from './context';
import { ApiError, badRequest, unwrap } from './errors';
import { trackEvent } from './events';
import { getEffectiveDate } from './effective-date';
import { isMissingStudySchema } from './study';
import { parseInviteInput, toBuddySummary } from '@/lib/buddies';
import { rankEntries, weekRange, type RankingRow, type WeeklyRanking } from '@/lib/ranking';
import type { AcceptInviteStatus, BuddiesPayload, BuddySummary, StudyRoom } from '@/lib/types';

const UNAVAILABLE = () =>
  new ApiError(503, 'Study buddies are not available yet. Please try again later.', 'buddies_unavailable');

function check<T>(op: string, res: { data: T | null; error: { code?: string } | null }): T | null {
  if (isMissingStudySchema(res.error)) throw UNAVAILABLE();
  return unwrap(op, res);
}

/** Buddies' bars for the day the viewer is living. Privacy is enforced in SQL (get_buddy_summaries). */
export async function getBuddies(ctx: Ctx): Promise<BuddiesPayload> {
  const { effectiveDate } = await getEffectiveDate(ctx);
  const sum = await ctx.supabase.rpc('get_buddy_summaries', { p_date: effectiveDate });
  if (isMissingStudySchema(sum.error)) return { available: false, summaries: [], rooms: [] };
  const rows = (unwrap('buddies.summaries', sum) ?? []) as Record<string, unknown>[];
  const summaries: BuddySummary[] = rows.map(toBuddySummary);

  const roomsRes = await ctx.supabase.rpc('get_my_study_rooms');
  const rooms = (roomsRes.error ? [] : (roomsRes.data ?? [])) as Record<string, unknown>[];
  return {
    available: true,
    summaries,
    rooms: rooms.map(
      (r): StudyRoom => ({
        id: String(r.id),
        name: String(r.name ?? ''),
        member_count: Number(r.member_count ?? 0),
        is_owner: r.is_owner === true,
      })
    ),
  };
}

/**
 * This week's totals for me and my buddies (Saturday-Friday by default). Totals only: the SQL function
 * returns a name and minutes per person and nothing else.
 */
export async function getWeeklyRanking(ctx: Ctx): Promise<WeeklyRanking> {
  const { effectiveDate } = await getEffectiveDate(ctx);
  const { from, to } = weekRange(effectiveDate, ctx.weekStartDay);
  const res = await ctx.supabase.rpc('get_weekly_ranking', { p_from: from, p_to: to });
  if (isMissingStudySchema(res.error)) return { available: false, from, to, entries: [] };
  const rows = (unwrap('buddies.ranking', res) ?? []) as Record<string, unknown>[];
  const parsed: RankingRow[] = rows.map((r) => ({
    buddy_id: String(r.buddy_id),
    display_name: String(r.display_name ?? 'Buddy'),
    minutes: Math.max(0, Number(r.minutes ?? 0)),
    is_me: r.is_me === true,
  }));
  return { available: true, from, to, entries: rankEntries(parsed) };
}

const inviteSchema = z.object({ room_id: z.string().uuid().nullish() });

/** A shareable code. Reuses a still-fresh personal code so repeated shares do not pile up. */
export async function createInvite(ctx: Ctx, input: unknown): Promise<{ code: string }> {
  const parsed = inviteSchema.safeParse(input ?? {});
  if (!parsed.success) throw badRequest('Invalid room.');
  const roomId = parsed.data.room_id ?? null;

  const soon = new Date(ctx.now.getTime() + 3 * 24 * 3600 * 1000).toISOString();
  let query = ctx.supabase
    .from('buddy_invites')
    .select('code')
    .eq('inviter_id', ctx.userId)
    .gt('expires_at', soon)
    .order('created_at', { ascending: false })
    .limit(1);
  query = roomId ? query.eq('room_id', roomId) : query.is('room_id', null);
  const existing = await query;
  if (isMissingStudySchema(existing.error)) throw UNAVAILABLE();
  const reuse = (existing.data ?? [])[0] as { code: string } | undefined;
  if (reuse) return { code: reuse.code };

  const res = await ctx.supabase.rpc('create_buddy_invite', { p_room_id: roomId });
  const code = check('buddies.createInvite', res) as unknown as string | null;
  if (!code) throw badRequest('Could not create an invite.');
  trackEvent(ctx.supabase, 'invite_created');
  return { code };
}

export async function peekInvite(
  ctx: Ctx,
  rawCode: string
): Promise<{ valid: boolean; inviter_name: string | null; room_name: string | null }> {
  const code = parseInviteInput(rawCode);
  if (!code) return { valid: false, inviter_name: null, room_name: null };
  const res = await ctx.supabase.rpc('peek_buddy_invite', { p_code: code });
  if (isMissingStudySchema(res.error)) return { valid: false, inviter_name: null, room_name: null };
  const row = ((unwrap('buddies.peek', res) ?? []) as Record<string, unknown>[])[0];
  return {
    valid: row?.valid === true,
    inviter_name: typeof row?.inviter_name === 'string' ? row.inviter_name : null,
    room_name: typeof row?.room_name === 'string' ? row.room_name : null,
  };
}

const acceptSchema = z.object({ code: z.string().min(1).max(200) });

export type AcceptResult = { status: AcceptInviteStatus; inviter_name: string | null; room_id: string | null };

export async function acceptInvite(ctx: Ctx, input: unknown): Promise<AcceptResult> {
  const parsed = acceptSchema.safeParse(input);
  const code = parsed.success ? parseInviteInput(parsed.data.code) : null;
  if (!code) return { status: 'invalid', inviter_name: null, room_id: null };
  return acceptCode(ctx.supabase, code);
}

/** Accepts a code and, when a NEW buddy was created, tells the inviter ("Rafi joined!"). */
export async function acceptCodeAndNotify(supabase: Ctx['supabase'], userId: string, code: string): Promise<AcceptResult> {
  const before = isPushConfigured() ? await listBuddyIds(supabase).catch(() => []) : [];
  const result = await acceptCode(supabase, code);
  if (result.status === 'connected') {
    try {
      after(() => notifyInviterJoined(supabase, userId, before));
    } catch {
      void notifyInviterJoined(supabase, userId, before); // outside a request scope (tests)
    }
  }
  return result;
}

/** Accepts a validated code with the signed-in client (also used right after OAuth, before a Ctx exists). */
export async function acceptCode(supabase: Ctx['supabase'], code: string): Promise<AcceptResult> {
  const res = await supabase.rpc('accept_buddy_invite', { p_code: code });
  const row = ((check('buddies.accept', res) ?? []) as Record<string, unknown>[])[0];
  if (row?.status === 'connected' || row?.status === 'room_joined') trackEvent(supabase, 'invite_accepted', { code });
  return {
    status: (typeof row?.status === 'string' ? row.status : 'invalid') as AcceptInviteStatus,
    inviter_name: typeof row?.inviter_name === 'string' ? row.inviter_name : null,
    room_id: typeof row?.room_id === 'string' ? row.room_id : null,
  };
}

/** Removes the connection for both people (either side may do it). */
export async function removeBuddy(ctx: Ctx, buddyId: string): Promise<void> {
  if (!z.string().uuid().safeParse(buddyId).success) throw badRequest('Invalid buddy.');
  const me = ctx.userId;
  const res = await ctx.supabase
    .from('buddy_connections')
    .delete()
    .or(`and(user_a.eq.${me},user_b.eq.${buddyId}),and(user_a.eq.${buddyId},user_b.eq.${me})`)
    .select('user_a');
  check('buddies.remove', res);
}

const roomSchema = z.object({ name: z.string().trim().min(1, 'Give the room a name.').max(40) });

export async function createRoom(ctx: Ctx, input: unknown): Promise<{ room_id: string; code: string }> {
  const parsed = roomSchema.safeParse(input);
  if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message ?? 'Invalid room.');
  const res = await ctx.supabase.rpc('create_study_room', { p_name: parsed.data.name });
  if (res.error?.code === '54000') throw badRequest('You can own at most 3 study rooms.');
  const roomId = check('buddies.createRoom', res) as unknown as string | null;
  if (!roomId) throw badRequest('Could not create the room.');
  const { code } = await createInvite(ctx, { room_id: roomId });
  return { room_id: roomId, code };
}

export async function leaveRoom(ctx: Ctx, roomId: string): Promise<void> {
  if (!z.string().uuid().safeParse(roomId).success) throw badRequest('Invalid room.');
  check('buddies.leaveRoom', await ctx.supabase.rpc('leave_study_room', { p_room_id: roomId }));
}
