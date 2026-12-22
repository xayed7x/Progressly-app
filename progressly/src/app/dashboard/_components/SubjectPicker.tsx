'use client';

import { useState } from 'react';
import { Plus, Check } from 'lucide-react';
import { SUGGESTED_SUBJECTS, MAX_SUBJECTS, normalizeSubjects } from '@/lib/study';
import { cn } from '@/lib/utils';

interface SubjectPickerProps {
  value: string[];
  onChange: (subjects: string[]) => void;
  className?: string;
  /** 'sheet' = on a raised sheet (chips use the surface tone); 'card' = on a surface card. */
  tone?: 'sheet' | 'card';
}

/** Tap-to-toggle subject chips plus a "your own" input. */
export function SubjectPicker({ value, onChange, className, tone = 'sheet' }: SubjectPickerProps) {
  const idle = tone === 'sheet' ? 'bg-surface' : 'bg-raised';
  const [custom, setCustom] = useState('');
  const lower = new Set(value.map((v) => v.toLowerCase()));
  const options = normalizeSubjects([...SUGGESTED_SUBJECTS, ...value]);

  const toggle = (name: string) => {
    if (lower.has(name.toLowerCase())) onChange(value.filter((v) => v.toLowerCase() !== name.toLowerCase()));
    else if (value.length < MAX_SUBJECTS) onChange(normalizeSubjects([...value, name]));
  };

  const addCustom = () => {
    const name = custom.trim();
    if (!name) return;
    if (!lower.has(name.toLowerCase())) onChange(normalizeSubjects([...value, name]));
    setCustom('');
  };

  return (
    <div className={className}>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Study subjects">
        {options.map((name) => {
          const on = lower.has(name.toLowerCase());
          return (
            <button
              key={name}
              type="button"
              role="checkbox"
              aria-checked={on}
              onClick={() => toggle(name)}
              className={cn(
                'inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-colors',
                on ? 'bg-accent-strong text-accent-foreground' : `${idle} text-ink-muted hover:text-ink`
              )}
            >
              {on && <Check className="h-4 w-4" aria-hidden="true" />}
              {name}
            </button>
          );
        })}
      </div>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          addCustom();
        }}
      >
        <input
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          maxLength={40}
          placeholder="Add your own (e.g. Geography)"
          aria-label="Add your own subject"
          className={`h-12 min-w-0 flex-1 rounded-xl border-0 ${idle} px-4 text-base text-ink shadow-[inset_0_0_0_1px_var(--line)] placeholder:text-ink-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent`}
        />
        <button
          type="submit"
          disabled={!custom.trim()}
          aria-label="Add subject"
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${idle} text-ink hover:bg-wash/5 disabled:opacity-40`}
        >
          <Plus className="h-5 w-5" />
        </button>
      </form>
    </div>
  );
}
