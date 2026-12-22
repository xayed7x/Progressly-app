'use client';

import { useCallback, useEffect, useState } from 'react';
import { Bell, Share } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  PUSH_ASK_EVENT,
  enablePush,
  getPushState,
  markAsked,
  readAskedAt,
  shouldOfferPush,
  type PushState,
} from '@/lib/push/client';

/**
 * Explainer card shown at the right moment (after the first finished session, or after sharing
 * an invite) BEFORE the browser prompt. iPhone without the Home Screen app gets install steps.
 */
export function PushPrompt() {
  const [state, setState] = useState<PushState | null>(null);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const offer = useCallback(async () => {
    const s = await getPushState();
    if (shouldOfferPush(s, readAskedAt(), Date.now())) {
      setState(s);
      setVisible(true);
    }
  }, []);

  useEffect(() => {
    window.addEventListener(PUSH_ASK_EVENT, offer);
    return () => window.removeEventListener(PUSH_ASK_EVENT, offer);
  }, [offer]);

  if (!visible || !state) return null;

  const close = () => {
    markAsked();
    setVisible(false);
  };

  const turnOn = async () => {
    setBusy(true);
    setError(null);
    try {
      await enablePush();
      markAsked();
      setVisible(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not turn notifications on.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="Notifications"
      className="rounded-3xl bg-surface p-5 shadow-[inset_0_0_0_1px_var(--line)]"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent/15 text-accent-text">
          {state === 'ios-install' ? <Share className="h-5 w-5" aria-hidden="true" /> : <Bell className="h-5 w-5" aria-hidden="true" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-extrabold text-ink">বন্ধু পড়া শুরু করলে জানাব</h2>
          <p className="text-sm text-ink-muted">We&apos;ll let you know when a buddy starts studying.</p>
        </div>
      </div>

      {state === 'ios-install' ? (
        <p className="mt-3 rounded-xl bg-raised px-4 py-3 text-sm text-ink">
          Add to Home Screen to get notifications: tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>, and open
          Progressly from there.
          <br />
          <span className="text-ink-muted">Home Screen-এ যোগ করো: Share চাপো, তারপর Add to Home Screen।</span>
        </p>
      ) : state === 'unsupported' ? null : (
        <>
          <p className="mt-3 text-sm text-ink-muted">
            Buddy joins, a gentle evening reminder, and a nudge if you forget to stop the timer. At most 3 a day, never at night.
          </p>
          {error && (
            <p role="alert" className="mt-2 text-sm text-warning">
              {error}
            </p>
          )}
        </>
      )}

      <div className="mt-4 flex gap-2">
        {state !== 'ios-install' && state !== 'unsupported' && (
          <Button variant="secondary" className="flex-1" onClick={turnOn} disabled={busy}>
            {busy ? 'Turning on…' : 'Turn on notifications'}
          </Button>
        )}
        <Button variant="ghost" className={state === 'ios-install' ? 'w-full' : ''} onClick={close}>
          {state === 'ios-install' ? 'Got it' : 'Not now'}
        </Button>
      </div>
    </section>
  );
}
