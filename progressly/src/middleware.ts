import { NextResponse, type NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/middleware';

/** Pages that require a signed-in user. */
const PROTECTED_PREFIXES = ['/dashboard', '/analytics', '/settings', '/chat', '/onboarding'];

function isProtected(pathname: string): boolean {
  return PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export async function middleware(request: NextRequest) {
  const { supabase, user, getResponse } = await updateSession(request);
  const { pathname } = request.nextUrl;

  // Signed-out users cannot open protected pages.
  if (!user && isProtected(pathname)) {
    const redirect = NextResponse.redirect(new URL('/', request.url));
    // Keep any cookie the session refresh set (e.g. cleared tokens).
    getResponse().cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }

  // Signed-in users landing on / or /login go to onboarding or the dashboard.
  if (user && (pathname === '/' || pathname === '/login')) {
    const { data: goals } = await supabase.from('goal').select('id').limit(1);
    const target = goals && goals.length > 0 ? '/dashboard' : '/onboarding';
    const redirect = NextResponse.redirect(new URL(target, request.url));
    getResponse().cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }

  return getResponse();
}

export const config = {
  // API routes authenticate themselves (401 JSON, not a redirect).
  matcher: [
    '/',
    '/login',
    '/dashboard/:path*',
    '/analytics/:path*',
    '/settings/:path*',
    '/chat/:path*',
    '/onboarding/:path*',
  ],
};
