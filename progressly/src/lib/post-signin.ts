import { parseInviteInput } from '@/lib/buddies';
import type { AcceptInviteStatus } from '@/lib/types';

const CONNECTED: AcceptInviteStatus[] = ['connected', 'already', 'room_joined'];

/**
 * Where the OAuth callback sends someone. There is no onboarding step any more:
 * everyone lands on Home, and Home opens Quick Setup when the user is new.
 */
export function postSignInPath(opts: {
  inviteCode: string | null;
  accept: { status: AcceptInviteStatus; inviter_name: string | null } | null;
}): string {
  const code = opts.inviteCode ? parseInviteInput(opts.inviteCode) : null;
  if (!code) return '/dashboard';
  if (opts.accept && CONNECTED.includes(opts.accept.status)) {
    const params = new URLSearchParams({ joined: opts.accept.inviter_name || 'your friend' });
    return `/dashboard?${params.toString()}`;
  }
  // Could not auto-accept (error, own code, full...): the invite page explains.
  return `/invite/${code}`;
}
