'use client';

import { useEffect, useState } from 'react';
import { Check, GraduationCap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { useDashboard } from '@/hooks/useDashboard';
import { updateStudyProfile, useBuddies } from '@/hooks/useStudy';
import { SubjectPicker } from '../dashboard/_components/SubjectPicker';
import { HoursStepper } from '../dashboard/_components/HoursStepper';
import { BuddiesPanel } from '../dashboard/_components/BuddiesPanel';
import { cn } from '@/lib/utils';

/**
 * "Study profile" (subjects, daily target, exam date, privacy switches) and "Study buddies".
 * Hidden until the study tables exist. Before a profile exists it offers the one-minute setup.
 */
export function StudySettings({ onSetupProfile }: { onSetupProfile: () => void }) {
  const { data, mutate } = useDashboard();
  const { data: buddies, mutate: mutateBuddies } = useBuddies(!!data?.study);
  const { toast } = useToast();
  const profile = data?.study?.profile ?? null;

  const [name, setName] = useState('');
  const [subjects, setSubjects] = useState<string[]>([]);
  const [hours, setHours] = useState(6);
  const [examDate, setExamDate] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setName(profile.display_name);
    setSubjects(profile.subjects);
    setHours(profile.daily_target_minutes > 0 ? profile.daily_target_minutes / 60 : 6);
    setExamDate(profile.exam_date ?? '');
  }, [profile]);

  if (!data || !data.study_available) return null;

  if (!profile) {
    return (
      <section aria-labelledby="study-h" className="space-y-3">
        <h2 id="study-h" className="px-1 text-sm font-semibold text-ink-muted">
          Study profile
        </h2>
        <div className="space-y-3 rounded-2xl bg-surface p-4 shadow-[inset_0_0_0_1px_var(--line)]">
          <p className="text-[15px] text-ink-muted">
            Set your subjects, daily target and exam date. This also unlocks study buddies.
          </p>
          <Button onClick={onSetupProfile}>
            <GraduationCap aria-hidden="true" />
            Set up your study profile (1 min)
          </Button>
        </div>
      </section>
    );
  }

  const dirty =
    name.trim() !== profile.display_name ||
    hours * 60 !== profile.daily_target_minutes ||
    examDate !== (profile.exam_date ?? '') ||
    subjects.join('|') !== profile.subjects.join('|');

  const save = async () => {
    setSaving(true);
    try {
      await updateStudyProfile({ display_name: name.trim() || undefined, subjects, daily_hours: hours, exam_date: examDate || null });
      await mutate();
      toast({ title: 'Saved', description: 'Your study settings were updated.' });
    } catch (e) {
      toast({ title: 'Could not save', description: e instanceof Error ? e.message : 'Try again.', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const setFlag = async (patch: { show_live_status?: boolean; show_non_study?: boolean }) => {
    try {
      await updateStudyProfile(patch);
      await mutate();
    } catch (e) {
      toast({ title: 'Could not change that', description: e instanceof Error ? e.message : 'Try again.', variant: 'destructive' });
    }
  };

  return (
    <section aria-labelledby="study-h" className="space-y-3">
      <h2 id="study-h" className="px-1 text-sm font-semibold text-ink-muted">
        Study profile
      </h2>
      <div className="space-y-5 rounded-2xl bg-surface p-4 shadow-[inset_0_0_0_1px_var(--line)]">
        <div>
          <label htmlFor="study-name" className="mb-1.5 block text-sm font-semibold text-ink">
            Name your buddies see
          </label>
          <Input id="study-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <p className="mb-1.5 text-sm font-semibold text-ink">Usual daily target</p>
          <HoursStepper hours={hours} onChange={setHours} min={0} label="Daily study target" tone="card" />
        </div>
        <div>
          <p className="mb-1.5 text-sm font-semibold text-ink">Subjects</p>
          <SubjectPicker value={subjects} onChange={setSubjects} tone="card" />
        </div>
        <div>
          <label htmlFor="study-exam" className="mb-1.5 block text-sm font-semibold text-ink">
            Exam date <span className="font-normal text-ink-muted">(optional)</span>
          </label>
          <Input id="study-exam" type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} />
        </div>
        <Button className="w-full" onClick={save} disabled={!dirty || saving || subjects.length === 0}>
          <Check aria-hidden="true" />
          {saving ? 'Saving…' : 'Save'}
        </Button>
      </div>

      <div className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-[inset_0_0_0_1px_var(--line)]">
        <Switch
          label="Show when I'm studying now"
          hint="Buddies see a live dot and the subject name only."
          checked={profile.show_live_status}
          onChange={(v) => setFlag({ show_live_status: v })}
        />
        <Switch
          label="Show other activities on the timer"
          hint="Sleep, leisure and other life categories. Off keeps the timer to your subjects."
          checked={profile.show_non_study}
          onChange={(v) => setFlag({ show_non_study: v })}
        />
      </div>

      <h2 id="buddies-h" className="px-1 pt-4 text-sm font-semibold text-ink-muted">
        Study buddies
      </h2>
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

export function Switch({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex min-h-[64px] w-full items-center justify-between gap-4 px-4 py-3 text-left hover:bg-white/[0.03]"
    >
      <span className="min-w-0">
        <span className="block text-[15px] font-medium text-ink">{label}</span>
        <span className="block text-sm text-ink-muted">{hint}</span>
      </span>
      <span className={cn('relative h-7 w-12 shrink-0 rounded-full transition-colors', checked ? 'bg-accent' : 'bg-white/15')} aria-hidden="true">
        <span className={cn('absolute top-1 h-5 w-5 rounded-full transition-all', checked ? 'left-6 bg-canvas' : 'left-1 bg-ink')} />
      </span>
    </button>
  );
}
