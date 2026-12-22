'use client';

import { Trophy } from 'lucide-react';
import { formatMinutes } from '@/lib/format';
import { rankingLine, type WeeklyRanking } from '@/lib/ranking';
import { cn } from '@/lib/utils';

/** The ranked list, mine highlighted. Used inside the buddies sheet. */
export function WeeklyRankingList({ ranking, className }: { ranking: WeeklyRanking; className?: string }) {
  if (!ranking.available || ranking.entries.length < 2) return null;
  const line = rankingLine(ranking.entries);
  return (
    <section aria-labelledby="ranking-h" className={className}>
      <h3 id="ranking-h" className="flex items-center gap-1.5 text-sm font-semibold text-ink">
        <Trophy className="h-4 w-4 text-warning" aria-hidden="true" />
        This week
      </h3>
      {line && <p className="mt-1 text-sm text-ink-muted">{line}</p>}
      <ol className="mt-2 overflow-hidden rounded-2xl bg-raised/60 shadow-[inset_0_0_0_1px_var(--line)]">
        {ranking.entries.map((e) => (
          <li
            key={e.buddy_id}
            aria-current={e.is_me ? 'true' : undefined}
            className={cn(
              'flex min-h-[44px] items-center gap-3 border-b border-line px-3.5 py-2 last:border-b-0',
              e.is_me && 'bg-accent/10'
            )}
          >
            <span className="tnum w-5 text-sm font-bold text-ink-muted">{e.rank}</span>
            <span className={cn('min-w-0 flex-1 truncate text-sm', e.is_me ? 'font-bold text-ink' : 'font-medium text-ink')}>
              {e.is_me ? 'You' : e.display_name}
            </span>
            <span className="tnum text-sm font-semibold text-ink">{formatMinutes(e.minutes)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Small Home card: my position and one line about the gap. Tapping opens the buddies sheet. */
export function WeeklyRankingCard({ ranking, onOpen }: { ranking: WeeklyRanking | undefined; onOpen: () => void }) {
  if (!ranking?.available || ranking.entries.length < 2) return null;
  const me = ranking.entries.find((e) => e.is_me);
  if (!me) return null;
  const line = rankingLine(ranking.entries);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`This week: you are number ${me.rank} of ${ranking.entries.length}. ${line ?? ''} Open`}
      className="flex min-h-[56px] w-full items-center gap-3 rounded-3xl bg-surface px-4 py-3 text-left shadow-[inset_0_0_0_1px_var(--line)] transition-colors hover:bg-raised/60"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-warning/15 text-warning">
        <Trophy className="h-5 w-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-semibold text-ink-muted">This week</span>
        <span className="block truncate text-sm font-bold text-ink">
          #{me.rank} of {ranking.entries.length} · {formatMinutes(me.minutes)}
        </span>
        {line && <span className="block truncate text-xs text-ink-muted">{line}</span>}
      </span>
    </button>
  );
}
