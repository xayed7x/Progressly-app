'use client';

import { useEffect, useState } from 'react';
import { applyTheme, parseTheme, THEME_KEY, type ThemeChoice } from '@/lib/theme';
import { cn } from '@/lib/utils';

const OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

/** Settings > Appearance: Auto (follow the system) / Light / Dark. Remembered on this device. */
export function AppearanceSettings() {
  const [choice, setChoice] = useState<ThemeChoice>('auto');

  useEffect(() => {
    try {
      setChoice(parseTheme(localStorage.getItem(THEME_KEY)));
    } catch {
      /* private mode */
    }
  }, []);

  // In Auto, follow the system live when it changes.
  useEffect(() => {
    if (choice !== 'auto') return;
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme('auto');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [choice]);

  const pick = (v: ThemeChoice) => {
    setChoice(v);
    applyTheme(v);
  };

  return (
    <section aria-labelledby="appearance-h">
      <h2 id="appearance-h" className="mb-2 px-1 text-sm font-semibold text-ink-muted">
        Appearance
      </h2>
      <div className="rounded-2xl bg-surface p-3 shadow-[inset_0_0_0_1px_var(--line)]">
        <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-1 rounded-xl bg-raised p-1">
          {OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={choice === o.value}
              onClick={() => pick(o.value)}
              className={cn(
                'min-h-[44px] rounded-lg text-sm font-semibold transition-colors',
                choice === o.value ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
