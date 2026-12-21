'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { androidChromeIntentUrl, detectInAppBrowser, type InAppBrowser } from '@/lib/in-app-browser';

/** Detects in-app browsers after mount (the server cannot know). `undefined` = not checked yet. */
export function useInAppBrowser(): InAppBrowser | undefined {
  const [state, setState] = useState<InAppBrowser | undefined>(undefined);
  useEffect(() => setState(detectInAppBrowser(navigator.userAgent)), []);
  return state;
}

/** Shown instead of the Google button inside WhatsApp/Messenger/Facebook/Instagram browsers. */
export function OpenInBrowserCard({ browser }: { browser: InAppBrowser }) {
  const [copied, setCopied] = useState(false);
  const url = typeof window !== 'undefined' ? window.location.href : '';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy this link', url);
    }
  };

  return (
    <div role="alert" className="mt-6 space-y-3 rounded-2xl bg-warning/10 p-4 text-sm text-ink">
      <p className="text-base font-bold">এই link-টা Chrome-এ খোলো</p>
      <p className="text-ink-muted">
        Google sign-in {browser.app ? `${browser.app}-এর` : 'এই'} ভেতরের browser-এ কাজ করে না।
        <br />
        Google sign-in does not work inside {browser.app ?? 'this app'}&apos;s browser. Open this link in Chrome.
      </p>
      {browser.platform === 'android' && (
        <Button asChild size="lg" className="w-full">
          <a href={androidChromeIntentUrl(url)}>
            <ExternalLink aria-hidden="true" />
            Chrome-এ খোলো / Open in Chrome
          </a>
        </Button>
      )}
      {browser.platform === 'ios' && (
        <p className="rounded-xl bg-surface px-3 py-2">
          উপরে বা নিচে <strong>⋯</strong> বা শেয়ার আইকনে চাপো, তারপর <strong>Open in Safari</strong>।
          <br />
          Tap <strong>⋯</strong> (or the share icon), then <strong>Open in Safari</strong>.
        </p>
      )}
      <Button type="button" variant="secondary" size="lg" className="w-full" onClick={copy}>
        {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        {copied ? 'Copied / কপি হয়েছে' : 'Copy link / লিংক কপি করো'}
      </Button>
    </div>
  );
}
