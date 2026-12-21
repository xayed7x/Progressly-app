/**
 * Google blocks OAuth inside in-app webviews (WhatsApp, Messenger, Facebook, Instagram...).
 * Pure helpers: detect those browsers and build the "open in Chrome" escape hatch.
 */
export interface InAppBrowser {
  /** true when Google sign-in will be refused. */
  inApp: boolean;
  /** Human label of the host app, when known. */
  app: string | null;
  platform: 'android' | 'ios' | 'other';
}

const APPS: { name: string; re: RegExp }[] = [
  { name: 'Messenger', re: /\bMessenger(?:Lite)?\b|FB_IAB\/MESSENGER|FBAN\/Orca/i },
  { name: 'Facebook', re: /\bFBAN\b|\bFBAV\b|\bFB_IAB\b|\bFBIOS\b|\bFBSS\b/i },
  { name: 'Instagram', re: /\bInstagram\b/i },
  { name: 'WhatsApp', re: /\bWhatsApp\b/i },
  { name: 'TikTok', re: /\bTikTok\b|musical_ly|BytedanceWebview|\bBytedance\b/i },
  { name: 'Snapchat', re: /\bSnapchat\b/i },
  { name: 'LINE', re: /\bLine\/\d/i },
  { name: 'Twitter', re: /\bTwitter(?:for(?:iPhone|Android))?\b/i },
  { name: 'LinkedIn', re: /\bLinkedInApp\b/i },
];

export function detectInAppBrowser(userAgent: string | null | undefined): InAppBrowser {
  const ua = userAgent ?? '';
  const platform: InAppBrowser['platform'] = /Android/i.test(ua)
    ? 'android'
    : /iPhone|iPad|iPod/i.test(ua)
      ? 'ios'
      : 'other';

  const named = APPS.find((a) => a.re.test(ua));
  if (named) return { inApp: true, app: named.name, platform };

  // Unknown host app: Android WebViews carry "; wv)"; iOS WKWebViews have no "Safari/" token
  // (Safari, Chrome "CriOS", Firefox "FxiOS" and Edge "EdgiOS" all do).
  if (platform === 'android' && /;\s*wv\)/i.test(ua)) return { inApp: true, app: null, platform };
  if (platform === 'ios' && /AppleWebKit/i.test(ua) && !/Safari\//i.test(ua)) {
    return { inApp: true, app: null, platform };
  }
  return { inApp: false, app: null, platform };
}

/** Android: an intent:// link that opens the same page in Chrome. */
export function androidChromeIntentUrl(pageUrl: string): string {
  const u = new URL(pageUrl);
  const scheme = u.protocol.replace(':', '');
  return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=${scheme};package=com.android.chrome;end`;
}
