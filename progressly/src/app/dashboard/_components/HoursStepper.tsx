'use client';

import { Minus, Plus } from 'lucide-react';

interface HoursStepperProps {
  hours: number;
  onChange: (hours: number) => void;
  min?: number;
  max?: number;
  label?: string;
  tone?: 'sheet' | 'card';
}

const STEP = 0.5;

/** Big +/- stepper in half-hour steps; shows "6h 30m". */
export function HoursStepper({ hours, onChange, min = 0.5, max = 16, label = 'Hours per day', tone = 'sheet' }: HoursStepperProps) {
  const outer = tone === 'sheet' ? 'bg-surface' : 'bg-raised';
  const inner = tone === 'sheet' ? 'bg-raised' : 'bg-surface';
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v * 2) / 2));
  const whole = Math.floor(hours);
  const mins = Math.round((hours - whole) * 60);
  return (
    <div className={`flex items-center justify-between gap-3 rounded-2xl ${outer} p-2`} role="group" aria-label={label}>
      <button
        type="button"
        onClick={() => onChange(clamp(hours - STEP))}
        disabled={hours <= min}
        aria-label="Less time"
        className={`flex h-14 w-14 items-center justify-center rounded-xl ${inner} text-ink hover:bg-white/5 disabled:opacity-40`}
      >
        <Minus className="h-5 w-5" />
      </button>
      <div className="tnum text-center" aria-live="polite">
        <span className="text-4xl font-extrabold text-ink">{whole}</span>
        <span className="ml-0.5 text-lg font-semibold text-ink-muted">h</span>
        {mins > 0 && (
          <>
            <span className="ml-2 text-4xl font-extrabold text-ink">{mins}</span>
            <span className="ml-0.5 text-lg font-semibold text-ink-muted">m</span>
          </>
        )}
      </div>
      <button
        type="button"
        onClick={() => onChange(clamp(hours + STEP))}
        disabled={hours >= max}
        aria-label="More time"
        className={`flex h-14 w-14 items-center justify-center rounded-xl ${inner} text-ink hover:bg-white/5 disabled:opacity-40`}
      >
        <Plus className="h-5 w-5" />
      </button>
    </div>
  );
}
