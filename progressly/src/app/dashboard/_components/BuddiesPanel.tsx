'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Facebook, MessageCircle, Share2, Trash2, UserPlus, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  ACCEPT_MESSAGES,
  acceptInviteRequest,
  createInviteRequest,
  createRoomRequest,
  leaveRoomRequest,
  removeBuddyRequest,
  updateStudyProfile,
} from '@/hooks/useStudy';
import { buildInviteUrl, buildShareLinks, parseInviteInput } from '@/lib/buddies';
import { formatMinutes } from '@/lib/format';
import { requestPushOffer } from '@/lib/push/client';
import type { WeeklyRanking } from '@/lib/ranking';
import type { BuddiesPayload } from '@/lib/types';
import { WeeklyRankingList } from './WeeklyRankingCard';
import { cn } from '@/lib/utils';

export interface BuddiesPanelProps {
  /** Create/fetch the invite code as soon as the panel is shown (sheet). Otherwise the user taps "Create invite link". */
  autoInvite: boolean;
  /** The share-card preview (needs today's minutes; only on Home). */
  showShareCard?: boolean;
  /** The privacy blurb + live-status switch (Settings has its own switch). */
  showPrivacy?: boolean;
  buddies: BuddiesPayload | undefined;
  /** This week's ranking (shown when there is at least one buddy). */
  ranking?: WeeklyRanking;
  showLiveStatus: boolean;
  displayName: string;
  dayNumber: number | null;
  studiedMinutes: number;
  /** Refresh buddies + dashboard after any change. */
  onChanged: () => Promise<unknown> | void;
}

export function BuddiesPanel({
  autoInvite,
  showShareCard = true,
  showPrivacy = true,
  buddies,
  ranking,
  showLiveStatus,
  displayName,
  dayNumber,
  studiedMinutes,
  onChanged,
}: BuddiesPanelProps) {
  const [code, setCode] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [joinInput, setJoinInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [roomName, setRoomName] = useState('');
  const [copied, setCopied] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [live, setLive] = useState(showLiveStatus);

  useEffect(() => setLive(showLiveStatus), [showLiveStatus]);

  const say = (tone: 'ok' | 'error', text: string) => setMessage({ tone, text });

  const makeCode = useCallback(() => {
    return createInviteRequest()
      .then((r) => setCode(r.code))
      .catch((e) => say('error', e instanceof Error ? e.message : 'Could not create an invite.'));
  }, []);

  useEffect(() => {
    if (autoInvite && !code) void makeCode();
  }, [autoInvite, code, makeCode]);

  const inviteUrl = useCallback(
    (c: string) => {
      const base = typeof window !== 'undefined' ? window.location.origin : '';
      return buildInviteUrl(base, c, { dayNumber, studiedMinutes, firstName: displayName });
    },
    [dayNumber, studiedMinutes, displayName]
  );

  const links = code ? buildShareLinks(inviteUrl(code), dayNumber, formatMinutes(studiedMinutes)) : null;

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
      requestPushOffer(); // right after inviting a friend: a good moment to offer notifications
    } catch {
      say('error', 'Could not copy. Select the link and copy it by hand.');
    }
  };

  const nativeShare = async () => {
    if (!links) return;
    try {
      await navigator.share({ title: 'Study with me on Progressly', text: links.text, url: links.url });
      requestPushOffer();
    } catch {
      /* cancelled */
    }
  };

  const join = async () => {
    const parsed = parseInviteInput(joinInput);
    if (!parsed) return say('error', 'Codes have 6 letters or numbers, like K7MQ2X.');
    setBusy(true);
    try {
      const res = await acceptInviteRequest(parsed);
      const ok = ['connected', 'room_joined', 'already'].includes(res.status);
      say(ok ? 'ok' : 'error', ACCEPT_MESSAGES[res.status]);
      if (ok) {
        setJoinInput('');
        await onChanged();
      }
    } catch (e) {
      say('error', e instanceof Error ? e.message : 'Could not join.');
    } finally {
      setBusy(false);
    }
  };

  const run = async (fn: () => Promise<unknown>, okText?: string) => {
    setBusy(true);
    try {
      await fn();
      await onChanged();
      if (okText) say('ok', okText);
    } catch (e) {
      say('error', e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const toggleLive = async () => {
    const next = !live;
    setLive(next);
    try {
      await updateStudyProfile({ show_live_status: next });
      await onChanged();
    } catch (e) {
      setLive(!next);
      say('error', e instanceof Error ? e.message : 'Could not change that.');
    }
  };

  const roomInvite = async (roomId: string, roomLabel: string) => {
    try {
      const { code: rc } = await createInviteRequest(roomId);
      const url = inviteUrl(rc);
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title: `Join "${roomLabel}" on Progressly`, url }).catch(() => undefined);
      } else {
        await copy(url);
        say('ok', `Invite link for "${roomLabel}" copied.`);
      }
    } catch (e) {
      say('error', e instanceof Error ? e.message : 'Could not create the invite.');
    }
  };

  const available = buddies?.available !== false;

  return (
    <>
      {!available ? (
        <p className="rounded-xl bg-surface p-4 text-sm text-ink-muted">
          Study buddies will be available soon. Check back after the next update.
        </p>
      ) : (
        <div className="space-y-7">
          {message && (
            <p
              role={message.tone === 'error' ? 'alert' : 'status'}
              className={cn(
                'rounded-xl px-4 py-3 text-sm',
                message.tone === 'error' ? 'bg-warning/10 text-warning' : 'bg-success/10 text-success'
              )}
            >
              {message.text}
            </p>
          )}

          {/* ---------- invite ---------- */}
          <section aria-labelledby="inv-h">
            <h3 id="inv-h" className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
              <UserPlus className="h-4 w-4 text-accent-text" aria-hidden="true" />
              Invite a friend
            </h3>
            {code ? (
              <>
                {showShareCard && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                  src={`/api/og/share?${new URLSearchParams({
                    ...(dayNumber !== null ? { d: String(dayNumber) } : {}),
                    m: String(Math.round(studiedMinutes)),
                    ...(displayName ? { n: displayName } : {}),
                  }).toString()}`}
                  alt={`Share card: ${dayNumber !== null ? `Day ${dayNumber}, ` : ''}${formatMinutes(studiedMinutes)} studied`}
                  width={1200}
                  height={630}
                  className="w-full rounded-2xl bg-surface"
                  />
                )}
                <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-surface px-4 py-3">
                  <div>
                    <p className="text-xs text-ink-muted">Invite code</p>
                    <p className="tnum text-2xl font-extrabold tracking-[0.2em] text-ink" aria-label={`Code ${code.split('').join(' ')}`}>
                      {code}
                    </p>
                  </div>
                  <Button variant="secondary" size="sm" onClick={() => copy(links!.url)}>
                    {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                    {copied ? 'Copied' : 'Copy link'}
                  </Button>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button asChild variant="secondary">
                    <a href={links!.whatsapp} target="_blank" rel="noopener noreferrer">
                      <MessageCircle aria-hidden="true" />
                      WhatsApp
                    </a>
                  </Button>
                  <Button asChild variant="secondary">
                    <a href={links!.facebook} target="_blank" rel="noopener noreferrer">
                      <Facebook aria-hidden="true" />
                      Facebook
                    </a>
                  </Button>
                  {typeof navigator !== 'undefined' && 'share' in navigator && (
                    <Button variant="secondary" className="col-span-2" onClick={nativeShare}>
                      <Share2 aria-hidden="true" />
                      More…
                    </Button>
                  )}
                </div>
              </>
            ) : autoInvite ? (
              <p className="text-sm text-ink-muted">Creating your invite…</p>
            ) : (
              <Button variant="secondary" onClick={() => void makeCode()}>
                <UserPlus aria-hidden="true" />
                Create invite link
              </Button>
            )}
          </section>

          {/* ---------- join ---------- */}
          <section aria-labelledby="join-h">
            <h3 id="join-h" className="mb-2 text-sm font-semibold text-ink">
              Have a code?
            </h3>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                join();
              }}
            >
              <input
                value={joinInput}
                onChange={(e) => setJoinInput(e.target.value)}
                placeholder="Code or invite link"
                aria-label="Invite code or link"
                autoCapitalize="characters"
                autoComplete="off"
                className="h-12 min-w-0 flex-1 rounded-xl border-0 bg-surface px-4 text-base uppercase text-ink shadow-[inset_0_0_0_1px_var(--line)] placeholder:normal-case placeholder:text-ink-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
              <Button type="submit" disabled={busy || !joinInput.trim()} className="h-12">
                Join
              </Button>
            </form>
          </section>

          {ranking && <WeeklyRankingList ranking={ranking} />}

          {/* ---------- buddies ---------- */}
          <section aria-labelledby="bud-h">
            <h3 id="bud-h" className="mb-2 text-sm font-semibold text-ink">
              Your buddies
            </h3>
            {(buddies?.summaries ?? []).length === 0 ? (
              <p className="rounded-xl bg-surface p-4 text-sm text-ink-muted">No buddies yet. Invite one above.</p>
            ) : (
              <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface">
                {buddies!.summaries.map((b) => (
                  <li key={b.buddy_id} className="flex min-h-[56px] items-center justify-between gap-3 px-4">
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-medium text-ink">{b.display_name}</span>
                      <span className="tnum block truncate text-xs text-ink-muted">
                        {formatMinutes(b.studied_minutes)}
                        {b.target_minutes > 0 && ` / ${formatMinutes(b.target_minutes)}`} today
                        {b.is_live && <span className="font-semibold text-accent-text"> · studying now{b.live_subject ? `: ${b.live_subject}` : ''}</span>}
                      </span>
                    </span>
                    {confirmRemove === b.buddy_id ? (
                      <span className="flex shrink-0 items-center gap-2">
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={busy}
                          onClick={() =>
                            run(async () => {
                              await removeBuddyRequest(b.buddy_id);
                              setConfirmRemove(null);
                            }, `${b.display_name} was removed. You no longer see each other.`)
                          }
                        >
                          Remove
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(null)}>
                          Keep
                        </Button>
                      </span>
                    ) : (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="hover:text-warning"
                        aria-label={`Remove ${b.display_name}`}
                        onClick={() => setConfirmRemove(b.buddy_id)}
                      >
                        <Trash2 />
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* ---------- rooms ---------- */}
          <section aria-labelledby="room-h">
            <h3 id="room-h" className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
              <Users className="h-4 w-4 text-accent-text" aria-hidden="true" />
              Study rooms <span className="font-normal text-ink-muted">(up to 6 people)</span>
            </h3>
            {(buddies?.rooms ?? []).length > 0 && (
              <ul className="mb-3 divide-y divide-line overflow-hidden rounded-2xl bg-surface">
                {buddies!.rooms.map((r) => (
                  <li key={r.id} className="flex min-h-[56px] items-center justify-between gap-2 pl-4 pr-2">
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-medium text-ink">{r.name}</p>
                      <p className="text-xs text-ink-muted">{r.member_count} of 6</p>
                    </div>
                    <div className="flex shrink-0 items-center">
                      {r.member_count < 6 && (
                        <Button size="sm" variant="ghost" onClick={() => roomInvite(r.id, r.name)}>
                          Invite
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="hover:text-warning"
                        disabled={busy}
                        onClick={() => run(() => leaveRoomRequest(r.id), `You left "${r.name}".`)}
                      >
                        Leave
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!roomName.trim()) return;
                run(async () => {
                  const r = await createRoomRequest(roomName.trim());
                  setRoomName('');
                  const url = inviteUrl(r.code);
                  if (typeof navigator !== 'undefined' && navigator.share) {
                    await navigator.share({ title: 'Join my study room on Progressly', url }).catch(() => undefined);
                  } else {
                    await copy(url);
                  }
                }, 'Room created. Share the invite link with up to 5 friends.');
              }}
            >
              <input
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                maxLength={40}
                placeholder="New room name, e.g. HSC crew"
                aria-label="New study room name"
                className="h-12 min-w-0 flex-1 rounded-xl border-0 bg-surface px-4 text-base text-ink shadow-[inset_0_0_0_1px_var(--line)] placeholder:text-ink-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
              <Button type="submit" variant="secondary" disabled={busy || !roomName.trim()} className="h-12">
                Create
              </Button>
            </form>
          </section>

          {/* ---------- privacy ---------- */}
          {showPrivacy && (
          <section aria-labelledby="priv-h" className="rounded-2xl bg-surface p-4">
            <h3 id="priv-h" className="text-sm font-semibold text-ink">
              Privacy
            </h3>
            <p className="mt-1 text-sm text-ink-muted">
              Buddies see only your daily total, your target, the subject names you study, and (if on) when you are
              studying right now. Never your notes, session names, goals or chats.
            </p>
            <button
              type="button"
              role="switch"
              aria-checked={live}
              onClick={toggleLive}
              className="mt-3 flex min-h-[44px] w-full items-center justify-between gap-3 text-left"
            >
              <span className="text-[15px] font-medium text-ink">Show when I&apos;m studying now</span>
              <span
                className={cn(
                  'relative h-7 w-12 shrink-0 rounded-full transition-colors',
                  live ? 'bg-accent' : 'bg-wash/15'
                )}
                aria-hidden="true"
              >
                <span
                  className={cn(
                    'absolute top-1 h-5 w-5 rounded-full bg-canvas transition-all',
                    live ? 'left-6' : 'left-1 bg-ink'
                  )}
                />
              </span>
            </button>
          </section>
          )}
        </div>
      )}
    </>
  );
}
