'use client';

import { useDashboard } from '@/hooks/useDashboard';
import { updateStudyProfile, useBuddies } from '@/hooks/useStudy';
import { useToast } from '@/hooks/use-toast';
import { BuddiesPanel } from '../dashboard/_components/BuddiesPanel';
import { Group, GroupTitle, Switch } from './ui';

/** Settings > Buddies: who you study with, and whether they see you studying live. */
export function BuddiesSettings() {
  const { data, mutate } = useDashboard();
  const profile = data?.study?.profile ?? null;
  const { data: buddies, mutate: mutateBuddies } = useBuddies(!!profile);
  const { toast } = useToast();
  if (!data || !profile) return null;

  const setLive = async (v: boolean) => {
    try {
      await updateStudyProfile({ show_live_status: v });
      await mutate();
    } catch (e) {
      toast({ title: 'Could not change that', description: e instanceof Error ? e.message : 'Try again.', variant: 'destructive' });
    }
  };

  return (
    <section aria-labelledby="buddies-h" className="space-y-3">
      <GroupTitle id="buddies-h">Buddies</GroupTitle>
      <Group>
        <Switch
          label="Show when I'm studying now"
          hint="Buddies see a live dot and the subject name only."
          checked={profile.show_live_status}
          onChange={setLive}
        />
      </Group>
      <div className="rounded-2xl bg-surface p-4 shadow-[inset_0_0_0_1px_var(--line)]">
        <BuddiesPanel
          autoInvite={false}
          showShareCard={false}
          showPrivacy={false}
          buddies={buddies}
          showLiveStatus={profile.show_live_status}
          displayName={profile.display_name.split(' ')[0]}
          dayNumber={null}
          studiedMinutes={0}
          onChanged={() => Promise.all([mutate(), mutateBuddies()])}
        />
      </div>
    </section>
  );
}
