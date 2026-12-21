'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getSupabaseBrowserClient } from '@/lib/supabase-client';
import { ACCEPT_MESSAGES, acceptInviteRequest } from '@/hooks/useStudy';
import type { AcceptInviteStatus } from '@/lib/types';

interface InviteClientProps {
  code: string | null;
  signedIn: boolean;
  /** null = unknown (signed out, cannot check) */
  valid: boolean | null;
  inviterName: string | null;
  roomName: string | null;
}

export const NEXT_COOKIE = 'progressly_next';

export function InviteClient({ code, signedIn, valid, inviterName, roomName }: InviteClientProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ status: AcceptInviteStatus } | null>(null);
  const [error, setError] = useState<string | null>(null);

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
      // After Google sign-in the callback sends the user back here (see auth/callback).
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

  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await acceptInviteRequest(code);
      setResult({ status: res.status });
      if (res.status === 'connected' || res.status === 'already' || res.status === 'room_joined') {
        setTimeout(() => router.push('/dashboard'), 1200);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not accept the invite.');
    } finally {
      setBusy(false);
    }
  };

  const who = inviterName ?? 'A friend';

  return (
    <Card>
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/15 text-accent">
        <Users className="h-7 w-7" aria-hidden="true" />
      </span>
      <h1 className="mt-4 text-2xl font-extrabold leading-tight text-ink">
        {signedIn ? `${who} invited you to study together` : 'You are invited to study together'}
      </h1>
      <p className="mt-2 text-ink-muted">
        {roomName ? `Join the study room "${roomName}". ` : ''}
        You will see each other&apos;s study time for the day and when you are studying now. Never notes, goals or chats.
      </p>

      {result ? (
        <p
          role="status"
          className={`mt-6 rounded-xl px-4 py-3 text-sm ${
            ['connected', 'already', 'room_joined'].includes(result.status) ? 'bg-success/10 text-success' : 'bg-warning/10 text-warning'
          }`}
        >
          {ACCEPT_MESSAGES[result.status]}
        </p>
      ) : signedIn ? (
        <Button size="lg" className="mt-6 w-full" onClick={accept} disabled={busy}>
          {busy ? 'Joining…' : 'Accept invite'}
        </Button>
      ) : (
        <Button size="lg" className="mt-6 w-full" onClick={signIn} disabled={busy}>
          {busy ? 'Opening Google…' : 'Sign in with Google to join'}
        </Button>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-warning">
          {error}
        </p>
      )}
      <p className="mt-4 text-center text-xs text-ink-muted">Invite code {code}</p>
    </Card>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="rounded-3xl bg-surface p-6 shadow-[inset_0_0_0_1px_var(--line)]">{children}</div>;
}
