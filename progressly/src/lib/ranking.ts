/** Weekly ranking: me + my buddies by study minutes. Pure helpers (no I/O), unit-tested. */
import { addDays, startOfWeek } from '@/lib/time';
import { formatMinutes } from '@/lib/format';

export interface RankingRow {
  buddy_id: string;
  display_name: string;
  minutes: number;
  is_me: boolean;
}

export interface RankedEntry extends RankingRow {
  /** 1-based; people with the same minutes share a rank. */
  rank: number;
}

export interface WeeklyRanking {
  available: boolean;
  /** First and last day of the ranking week (study dates, YYYY-MM-DD). */
  from: string;
  to: string;
  entries: RankedEntry[];
}

/** The 7-day week that contains `effectiveDate`, starting on `weekStartDay` (0 = Sunday ... 6 = Saturday). */
export function weekRange(effectiveDate: string, weekStartDay: number): { from: string; to: string } {
  const from = startOfWeek(effectiveDate, weekStartDay);
  return { from, to: addDays(from, 6) };
}

export function rankEntries(rows: RankingRow[]): RankedEntry[] {
  const sorted = [...rows].sort(
    (a, b) =>
      b.minutes - a.minutes ||
      Number(b.is_me) - Number(a.is_me) ||
      a.display_name.localeCompare(b.display_name) ||
      a.buddy_id.localeCompare(b.buddy_id)
  );
  return sorted.map((r) => ({ ...r, rank: 1 + sorted.filter((o) => o.minutes > r.minutes).length }));
}

/** One friendly line: "You're #1 this week" or "40m behind Rafi". null when there is nobody to compare with. */
export function rankingLine(entries: RankedEntry[]): string | null {
  const me = entries.find((e) => e.is_me);
  if (!me || entries.length < 2) return null;
  const others = entries.filter((e) => !e.is_me);
  if (entries.every((e) => e.minutes === 0)) return 'Nobody has studied yet this week. Be the first.';
  if (me.rank === 1) {
    const tied = others.find((o) => o.minutes === me.minutes);
    if (tied) return `You're tied for #1 with ${tied.display_name}`;
    const second = others[0];
    return `You're #1 this week, ${formatMinutes(me.minutes - second.minutes)} ahead of ${second.display_name}`;
  }
  // The closest person above me.
  const above = others.filter((o) => o.minutes > me.minutes).sort((a, b) => a.minutes - b.minutes)[0];
  return `${formatMinutes(above.minutes - me.minutes)} behind ${above.display_name}`;
}
