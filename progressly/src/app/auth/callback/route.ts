import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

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
      // Onboarding is complete once the user has saved at least one goal.
      // RLS limits this read to the user's own rows.
      const { data: goals } = await supabase
        .from('goal')
        .select('id')
        .eq('user_id', data.session.user.id)
        .limit(1);
      return NextResponse.redirect(`${origin}${goals && goals.length > 0 ? '/dashboard' : '/onboarding'}`);
    }
  }

  return NextResponse.redirect(`${origin}/`);
}
