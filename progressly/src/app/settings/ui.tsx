'use client';

import { cn } from '@/lib/utils';

/** iOS-style grouped list: one rounded surface, hairline dividers between rows. */
export function Group({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-[inset_0_0_0_1px_var(--line)]', className)}>
      {children}
    </div>
  );
}

export function GroupTitle({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="mb-2 px-1 text-sm font-semibold text-ink-muted">
      {children}
    </h2>
  );
}

export function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-h-[48px] items-center justify-between gap-3 px-4 py-2">
      <span className="text-[15px] text-ink">{label}</span>
      <span className="text-right text-[15px] text-ink-muted">{value}</span>
    </div>
  );
}

export function Switch({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex min-h-[64px] w-full items-center justify-between gap-4 px-4 py-3 text-left hover:bg-wash/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
    >
      <span className="min-w-0">
        <span className="block text-[15px] font-medium text-ink">{label}</span>
        <span className="block text-sm text-ink-muted">{hint}</span>
      </span>
      <span className={cn('relative h-7 w-12 shrink-0 rounded-full transition-colors', checked ? 'bg-accent' : 'bg-wash/15')} aria-hidden="true">
        <span className={cn('absolute top-1 h-5 w-5 rounded-full transition-all', checked ? 'left-6 bg-canvas' : 'left-1 bg-ink')} />
      </span>
    </button>
  );
}
