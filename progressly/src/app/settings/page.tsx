'use client';

import { useState } from 'react';
import { useDashboard } from '@/hooks/useDashboard';
import { useToast } from '@/hooks/use-toast';
import { studySetupPrefill } from '@/lib/study';
import { Skeleton } from '@/components/ui/skeleton';
import { QuickSetup } from '../dashboard/_components/QuickSetup';
import { ProfileSettings } from './ProfileSettings';
import { StudySettings } from './StudySettings';
import { SprintSettings } from './SprintSettings';
import { BuddiesSettings } from './BuddiesSettings';
import { NotificationSettings } from './NotificationSettings';
import { AppearanceSettings } from './AppearanceSettings';
import { InstallSettings } from './InstallSettings';
import { PrivacySettings } from './PrivacySettings';

/** Profile / Study / Sprint / Buddies / Notifications / Appearance / Install app. */
export default function SettingsPage() {
  const { data: dash, isLoading, mutate } = useDashboard();
  const { toast } = useToast();
  const [quickMode, setQuickMode] = useState<'default' | 'attach' | 'new' | null>(null);
  const activeSprint = dash?.challenge?.state === 'active';

  if (isLoading || !dash) {
    return (
      <div className="mx-auto w-full max-w-2xl space-y-6 px-4 pb-8 pt-6 md:pt-10" aria-busy="true" aria-label="Loading settings">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
        <Skeleton className="h-40 rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-7 px-4 pb-10 pt-6 md:pt-10">
      <h1 className="text-[28px] font-extrabold leading-tight tracking-tight text-ink">Settings</h1>

      <ProfileSettings />
      <StudySettings onSetupProfile={() => setQuickMode(activeSprint ? 'attach' : 'default')} />
      <SprintSettings onStartNew={() => setQuickMode(dash.study ? 'new' : activeSprint ? 'attach' : 'default')} />
      <BuddiesSettings />
      <NotificationSettings />
      <AppearanceSettings />
      <PrivacySettings />
      <InstallSettings />

      <QuickSetup
        open={quickMode !== null}
        onOpenChange={(o) => !o && setQuickMode(null)}
        mode={quickMode ?? 'default'}
        displayName={dash.study?.profile.display_name || ''}
        initial={studySetupPrefill(dash.challenge ?? null, dash.categories, dash.effective_date, dash.study?.profile)}
        onDone={async () => {
          setQuickMode(null);
          await mutate();
          toast({ title: 'Saved', description: 'Your study setup is ready.' });
        }}
      />
    </div>
  );
}
