import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { parseInviteInput, safeNextPath } from '@/lib/buddies';
import { postSignInPath } from '@/lib/post-signin';
import { acceptCodeAndNotify, type AcceptResult } from '@/server/buddies';

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (error) {
      console.error('[auth] code exchange failed', { code: error.code ?? 'unknown' });
      return NextResponse.redirect(`${origin}/?error=auth_failed`);
    }

    if (data.session) {
      // An invited friend: accept the invite right here so there is no second "Join" tap.
      const next = safeNextPath(request.cookies.get('progressly_next')?.value);
      const inviteCode = next ? parseInviteInput(next.replace('/invite/', '')) : null;
      let accept: AcceptResult | null = null;
      if (inviteCode) {
        try {
          accept = await acceptCodeAndNotify(supabase, data.session.user.id, inviteCode);
        } catch {
          console.error('[auth] invite auto-accept failed');
        }
      }
      // No onboarding step: Home opens Quick Setup for new users.
      const res = NextResponse.redirect(`${origin}${postSignInPath({ inviteCode, accept })}`);
      if (next) res.cookies.set('progressly_next', '', { path: '/', maxAge: 0 });
      return res;
    }
  }

  return NextResponse.redirect(`${origin}/`);
}
