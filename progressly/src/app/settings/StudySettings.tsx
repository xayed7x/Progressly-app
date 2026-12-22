'use client';

import { useEffect, useState } from 'react';
import { Check, GraduationCap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { useDashboard } from '@/hooks/useDashboard';
import { updateStudyProfile } from '@/hooks/useStudy';
import { apiFetch } from '@/lib/fetcher';
import { DEFAULT_DAY_START_HOUR } from '@/lib/time/effective-date';
import { SubjectPicker } from '../dashboard/_components/SubjectPicker';
import { HoursStepper } from '../dashboard/_components/HoursStepper';
import { Group, GroupTitle } from './ui';

const HOURS = Array.from({ length: 13 }, (_, h) => h);
const hourLabel = (h: number) => `${String(h).padStart(2, '0')}:00`;

/** Settings > Study: subjects, daily target, exam date, and when a new study day starts. */
const WEEK_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function StudySettings({ onSetupProfile }: { onSetupProfile: () => void }) {
  const { data, mutate } = useDashboard();
  const { toast } = useToast();
  const profile = data?.study?.profile ?? null;

  const [subjects, setSubjects] = useState<string[]>([]);
  const [hours, setHours] = useState(6);
  const [examDate, setExamDate] = useState('');
  const [dayStart, setDayStart] = useState(DEFAULT_DAY_START_HOUR);
  const [weekStart, setWeekStart] = useState(6);
  const [saving, setSaving] = useState(false);
  const savedWeekStart = data?.week_start_day ?? 6;
  const savedDayStart = data?.day_start_hour ?? DEFAULT_DAY_START_HOUR;

  useEffect(() => {
    if (!profile) return;
    setSubjects(profile.subjects);
    setHours(profile.daily_target_minutes > 0 ? profile.daily_target_minutes / 60 : 6);
    setExamDate(profile.exam_date ?? '');
  }, [profile]);
  useEffect(() => setDayStart(savedDayStart), [savedDayStart]);
  useEffect(() => setWeekStart(savedWeekStart), [savedWeekStart]);

  if (!data) return null;

  if (!profile) {
    return (
      <section aria-labelledby="study-h">
        <GroupTitle id="study-h">Study</GroupTitle>
        <div className="space-y-3 rounded-2xl bg-surface p-4 shadow-[inset_0_0_0_1px_var(--line)]">
          <p className="text-[15px] text-ink-muted">Pick your subjects, a daily target and an exam date. This also unlocks study buddies.</p>
          <Button onClick={onSetupProfile}>
            <GraduationCap aria-hidden="true" />
            Set up my study plan (1 min)
          </Button>
        </div>
      </section>
    );
  }

  const dirty =
    hours * 60 !== profile.daily_target_minutes ||
    examDate !== (profile.exam_date ?? '') ||
    subjects.join('|') !== profile.subjects.join('|') ||
    dayStart !== savedDayStart ||
    weekStart !== savedWeekStart;

  const save = async () => {
    setSaving(true);
    try {
      await updateStudyProfile({ subjects, daily_hours: hours, exam_date: examDate || null });
      if (dayStart !== savedDayStart) {
        await apiFetch('/api/user/day-start', { method: 'POST', body: JSON.stringify({ hour: dayStart }) });
      }
      if (weekStart !== savedWeekStart) {
        await apiFetch('/api/user/week-start', { method: 'POST', body: JSON.stringify({ day: weekStart }) });
      }
      await mutate();
      toast({ title: 'Saved', description: 'Your study settings were updated.' });
    } catch (e) {
      toast({ title: 'Could not save', description: e instanceof Error ? e.message : 'Try again.', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-labelledby="study-h">
      <GroupTitle id="study-h">Study</GroupTitle>
      <Group className="divide-y-0">
        <div className="space-y-5 p-4">
          <div>
            <p className="mb-1.5 text-sm font-semibold text-ink">Subjects</p>
            <SubjectPicker value={subjects} onChange={setSubjects} tone="card" />
          </div>
          <div>
            <p className="mb-1.5 text-sm font-semibold text-ink">Daily target</p>
            <HoursStepper hours={hours} onChange={setHours} min={0} label="Daily study target" tone="card" />
          </div>
          <div>
            <label htmlFor="study-exam" className="mb-1.5 block text-sm font-semibold text-ink">
              Exam date <span className="font-normal text-ink-muted">(optional)</span>
            </label>
            <Input id="study-exam" type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} />
          </div>
          <div>
            <label htmlFor="day-start" className="mb-1.5 block text-sm font-semibold text-ink">
              New day starts at
            </label>
            <select
              id="day-start"
              value={dayStart}
              onChange={(e) => setDayStart(Number(e.target.value))}
              className="h-12 w-full rounded-xl bg-raised px-3 text-[15px] text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {HOURS.map((h) => (
                <option key={h} value={h}>
                  {hourLabel(h)}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-sm text-ink-muted">Study after midnight still counts for the day before, until this time.</p>
          </div>
          <div>
            <label htmlFor="week-start" className="mb-1.5 block text-sm font-semibold text-ink">
              Week starts on
            </label>
            <select
              id="week-start"
              value={weekStart}
              onChange={(e) => setWeekStart(Number(e.target.value))}
              className="h-12 w-full rounded-xl bg-raised px-3 text-[15px] text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {WEEK_DAYS.map((d, i) => (
                <option key={d} value={i}>
                  {d}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-sm text-ink-muted">Used for the weekly ranking with your buddies and the weekly chart.</p>
          </div>
          <Button className="w-full" onClick={save} disabled={!dirty || saving || subjects.length === 0}>
            <Check aria-hidden="true" />
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </Group>
    </section>
  );
}
