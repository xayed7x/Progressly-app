import { formatMinutes } from '@/lib/format';
import type { PushType } from './rules';

export interface PushPayload {
  title: string;
  body: string;
  /** Where a tap goes (same-site path). */
  url: string;
  /** Same tag = the newer notification replaces the older one. */
  tag: string;
  icon?: string;
}

const ICON = '/web-app-manifest-192x192.png';

/** Bangla first line (the title), English second line (the body). Short on purpose. */
export function buddyLiveMessage(buddyName: string, subject: string, buddyId: string): PushPayload {
  return {
    title: `${buddyName} ${subject} পড়া শুরু করেছে। তুমিও বসবে?`,
    body: `${buddyName} just started studying ${subject}. Join in?`,
    url: '/dashboard',
    tag: `buddy-live-${buddyId}`,
    icon: ICON,
  };
}

export function buddyJoinedMessage(buddyName: string, buddyId: string): PushPayload {
  return {
    title: `${buddyName} তোমার study buddy হয়েছে!`,
    body: `${buddyName} is now your study buddy.`,
    url: '/dashboard',
    tag: `buddy-joined-${buddyId}`,
    icon: ICON,
  };
}

export function eveningMessage(studiedMinutes: number, targetMinutes: number): PushPayload {
  const studied = formatMinutes(studiedMinutes);
  const target = formatMinutes(targetMinutes);
  return {
    title: `আজ এখন পর্যন্ত ${studied}। Target ${target}। এখনই একটা session শুরু করো?`,
    body: `${studied} studied today, target ${target}. Start a session now?`,
    url: '/dashboard',
    tag: 'evening-reminder',
    icon: ICON,
  };
}

export function forgottenTimerMessage(runningMs: number): PushPayload {
  const hours = Math.max(3, Math.floor(runningMs / 3_600_000));
  return {
    title: `Timer ${hours} ঘণ্টা ধরে চলছে। থামাতে ভুলে গেছ?`,
    body: `Your timer has been running for ${hours} hours. Forgot to stop it?`,
    url: '/dashboard',
    tag: 'forgotten-timer',
    icon: ICON,
  };
}

export function testMessage(): PushPayload {
  return {
    title: 'Notification ঠিকমতো কাজ করছে ✅',
    body: 'Notifications are working on this device.',
    url: '/settings',
    tag: 'test',
    icon: ICON,
  };
}

export type { PushType };
