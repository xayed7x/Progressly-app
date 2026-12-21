import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { getContext } from '@/server/context';
import { peekInvite } from '@/server/buddies';
import { parseInviteContext, parseInviteInput } from '@/lib/buddies';
import { InviteClient } from './InviteClient';

type Props = {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ d?: string; m?: string; n?: string }>;
};

async function originFromHeaders(): Promise<string> {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host');
  const proto = h.get('x-forwarded-proto') ?? (host?.startsWith('localhost') ? 'http' : 'https');
  return host ? `${proto}://${host}` : 'https://progressly-app.vercel.app';
}

/** The link preview (WhatsApp / Facebook) shows the sender's "Day X - 6h 30m studied" card. */
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { code } = await params;
  const q = await searchParams;
  const origin = await originFromHeaders();
  const card = new URL('/api/og/share', origin);
  for (const key of ['d', 'm', 'n'] as const) {
    const v = q[key];
    if (typeof v === 'string') card.searchParams.set(key, v);
  }
  const who = typeof q.n === 'string' && /^[A-Za-z][A-Za-z.'-]{0,23}$/.test(q.n) ? q.n : null;
  const title = who ? `${who} invited you to study together` : 'Study with me on Progressly';
  const description = 'Join my study buddies: see each other\'s daily progress and keep each other going.';
  return {
    title,
    description,
    // The code is a credential: keep invite pages out of search results.
    robots: { index: false, follow: false },
    alternates: { canonical: `/invite/${encodeURIComponent(code)}` },
    openGraph: { title, description, url: `${origin}/invite/${encodeURIComponent(code)}`, images: [{ url: card.toString(), width: 1200, height: 630 }] },
    twitter: { card: 'summary_large_image', title, description, images: [card.toString()] },
  };
}

export default async function InvitePage({ params, searchParams }: Props) {
  const { code: rawCode } = await params;
  const link = parseInviteContext(await searchParams);
  const code = parseInviteInput(rawCode);
  const ctx = await getContext();

  // Signed-in users see who is inviting them; signed-out users only see a generic invitation.
  const peek = ctx && code ? await peekInvite(ctx, code) : null;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <InviteClient
        code={code}
        signedIn={!!ctx}
        valid={code ? (peek ? peek.valid : null) : false}
        inviterName={peek?.inviter_name ?? null}
        roomName={peek?.room_name ?? null}
        linkName={link.name}
        linkMinutes={link.minutes}
      />
    </main>
  );
}
