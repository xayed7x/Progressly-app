import 'server-only';
import { randomUUID } from 'crypto';
import type { Ctx } from '../context';
import { dbError } from '../errors';
import { CONVERSATION_REUSE_DAYS } from '@/lib/chat/limits';

/** `timestamp without time zone` columns: store UTC without a zone suffix. */
const utcNow = () => new Date().toISOString().replace('Z', '');

export interface ChatMessageRow {
  id: string;
  role: string;
  content: string;
  created_at: string;
}

/** The most recent conversation started within the reuse window, if any. */
export async function findRecentConversation(ctx: Ctx): Promise<{ id: string; created_at: string } | null> {
  const since = new Date(ctx.now.getTime() - CONVERSATION_REUSE_DAYS * 86_400_000)
    .toISOString()
    .replace('Z', '');
  const { data, error } = await ctx.supabase
    .from('conversations')
    .select('id, created_at')
    .eq('user_id', ctx.userId)
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(1);
  if (error) throw dbError('chat.conversation.find', error);
  return data?.[0] ?? null;
}

export async function getOrCreateConversation(ctx: Ctx): Promise<string> {
  const existing = await findRecentConversation(ctx);
  if (existing) return existing.id;
  const id = randomUUID();
  const { error } = await ctx.supabase
    .from('conversations')
    .insert({ id, user_id: ctx.userId, created_at: utcNow() });
  if (error) throw dbError('chat.conversation.create', error);
  return id;
}

/** Oldest-first. */
export async function listMessages(ctx: Ctx, conversationId: string, limit: number): Promise<ChatMessageRow[]> {
  const { data, error } = await ctx.supabase
    .from('messages')
    .select('id, role, content, created_at')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw dbError('chat.messages.list', error);
  return ((data ?? []) as ChatMessageRow[]).reverse();
}

export async function saveMessage(
  ctx: Ctx,
  conversationId: string,
  role: 'user' | 'assistant',
  content: string
): Promise<string> {
  const id = randomUUID();
  const { error } = await ctx.supabase.from('messages').insert({
    id,
    conversation_id: conversationId,
    user_id: ctx.userId,
    role,
    content,
    created_at: utcNow(),
  });
  if (error) throw dbError('chat.messages.save', error);
  return id;
}
