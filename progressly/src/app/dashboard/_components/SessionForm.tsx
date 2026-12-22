'use client';

import { useMemo, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { logActivity } from '@/app/dashboard/activity-actions';
import type { ActivityReadWithCategory, Category } from '@/lib/types';
import { cn } from '@/lib/utils';

/** Adds a finished study session: which subject, from when to when. */
export function SessionForm({
  subjects,
  date,
  lastEndTime,
  onLogged,
}: {
  /** The user's study subjects (categories). */
  subjects: Category[];
  /** The study day the session belongs to (YYYY-MM-DD). */
  date: string;
  lastEndTime?: string;
  onLogged: (activity?: ActivityReadWithCategory) => void;
}) {
  const [subjectId, setSubjectId] = useState<number | null>(null);
  const [start, setStart] = useState(lastEndTime?.slice(0, 5) ?? '');
  const [end, setEnd] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const chosen = useMemo(() => subjects.find((s) => s.id === subjectId) ?? subjects[0] ?? null, [subjects, subjectId]);

  if (subjects.length === 0) {
    return <p className="text-sm text-ink-muted">Add a subject in Settings first.</p>;
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chosen || saving) return;
    setError(null);
    setSaving(true);
    try {
      const formData = new FormData();
      formData.set('activity_name', chosen.name);
      formData.set('category_id', String(chosen.id));
      formData.set('start_time', start);
      formData.set('end_time', end);
      const result = await logActivity(formData, date);
      if (result.success) onLogged(result.data || undefined);
      else setError(result.error || "Couldn't save that session. Please try again.");
    } catch {
      setError("Couldn't save that session. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-2">
        <Label className="text-ink-muted">Subject</Label>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Subject">
          {subjects.map((s) => {
            const active = chosen?.id === s.id;
            return (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setSubjectId(s.id)}
                className={cn(
                  'inline-flex min-h-[44px] items-center rounded-full px-4 text-sm font-semibold transition-colors',
                  active ? 'bg-raised text-ink ring-2 ring-accent' : 'bg-raised/60 text-ink-muted hover:bg-raised hover:text-ink'
                )}
              >
                {s.name}
              </button>
            );
          })}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label htmlFor="session-start" className="text-ink-muted">Start</Label>
          <Input id="session-start" type="time" value={start} onChange={(e) => setStart(e.target.value)} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="session-end" className="text-ink-muted">End</Label>
          <Input id="session-end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} required />
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-warning">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={saving}>
        {saving ? 'Saving…' : 'Save session'}
      </Button>
    </form>
  );
}
