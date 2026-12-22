'use client';

import { useCallback, useEffect, useState } from 'react';
import useSWR from 'swr';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { apiFetch, fetcher } from '@/lib/fetcher';
import {
  disablePush,
  enablePush,
  getDiagnostics,
  getPushState,
  showLocalTest,
  type PushDiagnostics,
  type PushState,
} from '@/lib/push/client';
import type { PushPrefs } from '@/lib/push/rules';
import { Group, GroupTitle, Switch } from './ui';

interface PrefsResponse {
  prefs: PushPrefs;
  devices: number;
}

const TYPES: { key: 'buddy_live' | 'buddy_joined' | 'evening_reminder' | 'forgotten_timer' | 'weekly_result'; label: string; hint: string }[] = [
  { key: 'buddy_live', label: 'A buddy starts studying', hint: 'At most once per buddy every 3 hours.' },
  { key: 'buddy_joined', label: 'Someone joins as your buddy', hint: 'When a friend accepts your invite.' },
  { key: 'evening_reminder', label: 'Evening reminder', hint: 'Only if you are below half of today\'s target.' },
  { key: 'forgotten_timer', label: 'Forgotten timer', hint: 'When a timer runs for more than 3 hours.' },
  { key: 'weekly_result', label: 'Week result', hint: 'Your ranking among buddies, on the last evening of the week.' },
];

/** Settings > Notifications: master switch, per-type switches, evening time and a test button. */
export function NotificationSettings() {
  const { data, mutate } = useSWR<PrefsResponse>('/api/push/prefs', fetcher);
  const { toast } = useToast();
  const [device, setDevice] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [time, setTime] = useState('19:00');
  const [morningTime, setMorningTime] = useState('07:30');
  const [diag, setDiag] = useState<PushDiagnostics | null>(null);

  const refreshDevice = useCallback(async () => {
    setDevice(await getPushState());
    setDiag(await getDiagnostics());
  }, []);
  useEffect(() => {
    void refreshDevice();
  }, [refreshDevice]);
  useEffect(() => {
    if (data) {
      setTime(data.prefs.evening_time);
      setMorningTime(data.prefs.morning_time);
    }
  }, [data]);

  const fail = (e: unknown) =>
    toast({ title: 'Something went wrong', description: e instanceof Error ? e.message : 'Please try again.', variant: 'destructive' });

  const save = async (patch: Partial<PushPrefs>) => {
    try {
      await mutate(
        apiFetch<PrefsResponse>('/api/push/prefs', { method: 'PUT', body: JSON.stringify(patch) }),
        { revalidate: false }
      );
    } catch (e) {
      fail(e);
    }
  };

  const toggleMaster = async (on: boolean) => {
    setBusy(true);
    try {
      if (on) await enablePush();
      else await disablePush();
      await mutate();
    } catch (e) {
      fail(e);
    } finally {
      await refreshDevice();
      setBusy(false);
    }
  };

  const sendTest = async () => {
    setBusy(true);
    try {
      await apiFetch('/api/push/test', { method: 'POST' });
      toast({ title: 'Test sent', description: 'It should arrive in a few seconds.' });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const localTest = async () => {
    try {
      await showLocalTest();
      toast({ title: 'Local test shown', description: 'Check your notification shade.' });
    } catch (e) {
      fail(e);
    } finally {
      setDiag(await getDiagnostics());
    }
  };

  if (!data || device === null) return null;
  const master = data.prefs.enabled && device === 'on';

  return (
    <section aria-labelledby="notif-h" className="space-y-3">
      <GroupTitle id="notif-h">Notifications</GroupTitle>

      {device === 'ios-install' && (
        <p className="rounded-2xl bg-surface p-4 text-[15px] text-ink shadow-[inset_0_0_0_1px_var(--line)]">
          Add to Home Screen to get notifications: tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>, and
          open Progressly from there.
        </p>
      )}
      {device === 'unsupported' && (
        <p className="rounded-2xl bg-surface p-4 text-[15px] text-ink-muted shadow-[inset_0_0_0_1px_var(--line)]">
          This browser can&apos;t show notifications.
        </p>
      )}
      {device === 'denied' && (
        <p className="rounded-2xl bg-surface p-4 text-[15px] text-warning shadow-[inset_0_0_0_1px_var(--line)]">
          Notifications are blocked for this site. Allow them in your browser&apos;s site settings, then come back.
        </p>
      )}

      {(device === 'on' || device === 'off') && (
        <Group>
          <Switch
            label="Notifications on this device"
            hint={master ? 'On. Quiet hours: 11 PM to 7 AM. Max 3 a day.' : 'Turn on to get nudges and buddy updates.'}
            checked={master}
            onChange={(v) => !busy && void toggleMaster(v)}
          />
          {master && (
            <>
              {TYPES.map((t) => (
                <Switch
                  key={t.key}
                  label={t.label}
                  hint={t.hint}
                  checked={data.prefs[t.key]}
                  onChange={(v) => void save({ [t.key]: v })}
                />
              ))}
              <div className="flex min-h-[64px] items-center justify-between gap-4 px-4 py-3">
                <label htmlFor="evening-time" className="min-w-0">
                  <span className="block text-[15px] font-medium text-ink">Evening reminder time</span>
                  <span className="block text-sm text-ink-muted">In your own time zone.</span>
                </label>
                <Input
                  id="evening-time"
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  onBlur={() => time && time !== data.prefs.evening_time && void save({ evening_time: time })}
                  className="w-32 bg-raised"
                />
              </div>
              <Switch
                label="Morning plan"
                hint="A short plan for the day. Off until you turn it on."
                checked={data.prefs.morning_plan}
                onChange={(v) => void save({ morning_plan: v })}
              />
              {data.prefs.morning_plan && (
                <div className="flex min-h-[64px] items-center justify-between gap-4 px-4 py-3">
                  <label htmlFor="morning-time" className="min-w-0">
                    <span className="block text-[15px] font-medium text-ink">Morning plan time</span>
                    <span className="block text-sm text-ink-muted">Between 7 AM and noon.</span>
                  </label>
                  <Input
                    id="morning-time"
                    type="time"
                    min="07:00"
                    max="11:59"
                    value={morningTime}
                    onChange={(e) => setMorningTime(e.target.value)}
                    onBlur={() => morningTime && morningTime !== data.prefs.morning_time && void save({ morning_time: morningTime })}
                    className="w-32 bg-raised"
                  />
                </div>
              )}
            </>
          )}
        </Group>
      )}

      {diag && (
        <details className="rounded-2xl bg-surface p-4 text-sm shadow-[inset_0_0_0_1px_var(--line)]">
          <summary className="cursor-pointer font-medium text-ink-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
            Troubleshoot
          </summary>
          <dl className="mt-3 space-y-1 text-ink">
            <div className="flex justify-between gap-3"><dt className="text-ink-muted">Permission</dt><dd>{diag.permission}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-ink-muted">Service worker</dt><dd className="break-all text-right">{diag.workerUrl}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-ink-muted">Subscription</dt><dd>{diag.hasSubscription ? 'yes' : 'no'}</dd></div>
          </dl>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={localTest}>Show local test</Button>
            <Button variant="secondary" onClick={sendTest} disabled={busy}>Send test notification</Button>
          </div>
        </details>
      )}
    </section>
  );
}
