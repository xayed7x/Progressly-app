'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { OpenInBrowserCard, useInAppBrowser } from '@/components/OpenInBrowserCard';
import { getSupabaseBrowserClient } from '@/lib/supabase-client';
import { ACCEPT_MESSAGES, acceptInviteRequest } from '@/hooks/useStudy';
import { formatMinutes } from '@/lib/format';
import type { AcceptInviteStatus } from '@/lib/types';

interface InviteClientProps {
  code: string | null;
  signedIn: boolean;
  /** null = unknown (signed out, cannot check) */
  valid: boolean | null;
  inviterName: string | null;
  roomName: string | null;
  /** Latin first name from the share link (works signed out). */
  linkName: string;
  /** Minutes the inviter had studied when sharing (social proof). */
  linkMinutes: number | null;
}

export const NEXT_COOKIE = 'progressly_next';
const OK: AcceptInviteStatus[] = ['connected', 'already', 'room_joined'];

export function InviteClient({ code, signedIn, valid, inviterName, roomName, linkName, linkMinutes }: InviteClientProps) {
  const router = useRouter();
  const browser = useInAppBrowser();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ status: AcceptInviteStatus; name: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  // Signed in (e.g. already had an account): connect right away, no second tap.
  useEffect(() => {
    if (!signedIn || !code || valid === false || started.current) return;
    started.current = true;
    setBusy(true);
    acceptInviteRequest(code)
      .then((res) => {
        const name = res.inviter_name ?? inviterName ?? (linkName || null);
        setResult({ status: res.status, name });
        if (OK.includes(res.status)) {
          setTimeout(() => router.push(`/dashboard?joined=${encodeURIComponent(name ?? 'your friend')}`), 1200);
        }
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not accept the invite.'))
      .finally(() => setBusy(false));
  }, [signedIn, code, valid, inviterName, linkName, router]);

  if (!code || valid === false) {
    return (
      <Card>
        <h1 className="text-2xl font-extrabold text-ink">This invite doesn&apos;t work</h1>
        <p className="mt-2 text-ink-muted">The link may have expired or been mistyped. Ask your friend for a new one.</p>
        <Button asChild className="mt-6 w-full">
          <Link href="/dashboard">Go to Progressly</Link>
        </Button>
      </Card>
    );
  }

  const signIn = async () => {
    setBusy(true);
    setError(null);
    try {
      // After Google sign-in the callback accepts the invite and lands on Home (see auth/callback).
      document.cookie = `${NEXT_COOKIE}=${encodeURIComponent(`/invite/${code}`)}; path=/; max-age=900; samesite=lax`;
      const { error: err } = await getSupabaseBrowserClient().auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });
      if (err) throw err;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start sign-in.');
      setBusy(false);
    }
  };

  const who = inviterName ?? (linkName || null);
  const okResult = result && OK.includes(result.status);

  return (
    <Card>
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/15 text-accent-text">
        <Users className="h-7 w-7" aria-hidden="true" />
      </span>

      {okResult ? (
        <>
          <h1 className="mt-4 text-2xl font-extrabold leading-tight text-ink">
            তুমি আর {result.name ?? 'তোমার বন্ধু'} এখন study buddy
          </h1>
          <p role="status" className="mt-2 rounded-xl bg-success/10 px-4 py-3 text-sm font-semibold text-success">
            You and {result.name ?? 'your friend'} are now study buddies
          </p>
        </>
      ) : (
        <>
          <h1 className="mt-4 text-2xl font-extrabold leading-tight text-ink">
            {who ? `${who} তোমাকে একসাথে পড়তে ডেকেছে` : 'তোমাকে একসাথে পড়তে ডাকা হয়েছে'}
          </h1>
          <p className="mt-1 text-base font-semibold text-ink-muted">
            {who ? `${who} invited you to study together` : 'You are invited to study together'}
          </p>
          {who && linkMinutes !== null && linkMinutes > 0 && (
            <p className="mt-3 rounded-xl bg-accent/10 px-4 py-2 text-sm font-semibold text-accent-text">
              {who} আজ {formatMinutes(linkMinutes)} পড়েছে · {who} studied {formatMinutes(linkMinutes)} today
            </p>
          )}
          <p className="mt-3 text-ink">
            পড়ার সময় ট্র্যাক করো, একে অপরের progress দেখো, ১০০ দিনের streak রাখো।
          </p>
          <p className="mt-1 text-sm text-ink-muted">
            Track your study time, see each other&apos;s progress, keep a 100-day streak.
            {roomName ? ` Study room: "${roomName}".` : ''}
          </p>
        </>
      )}

      {result && !okResult ? (
        <>
          <p role="status" className="mt-6 rounded-xl bg-warning/10 px-4 py-3 text-sm text-warning">
            {ACCEPT_MESSAGES[result.status]}
          </p>
          <Button asChild size="lg" className="mt-4 w-full">
            <Link href="/dashboard">Go to Home</Link>
          </Button>
        </>
      ) : okResult ? null : signedIn ? (
        <p role="status" className="mt-6 text-sm text-ink-muted">
          {busy ? 'Joining… / যোগ দেওয়া হচ্ছে…' : ''}
        </p>
      ) : browser === undefined ? null : browser.inApp ? (
        <OpenInBrowserCard browser={browser} />
      ) : (
        <Button size="lg" className="mt-6 w-full" onClick={signIn} disabled={busy}>
          {busy ? 'Opening Google…' : 'Google দিয়ে যোগ দাও / Join with Google'}
        </Button>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-warning">
          {error}
        </p>
      )}
    </Card>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="rounded-3xl bg-surface p-6 shadow-[inset_0_0_0_1px_var(--line)]">{children}</div>;
}
