/**
 * Per-category time totals for one day. Shared by the server (summary API,
 * AI context, analytics) and the dashboard pie so the numbers always match.
 */
import { durationMinutes } from '@/lib/time';

export const UNCATEGORIZED = { id: -1, name: 'Uncategorized', color: '#64748b' } as const;

export interface SummarizableActivity {
  start_time: string;
  end_time: string;
  category: { id: number; name: string; color: string } | null;
}

export interface CategoryTotal {
  id: number;
  name: string;
  color: string;
  /** minutes */
  duration: number;
}

export function summarizeByCategory(activities: SummarizableActivity[]): CategoryTotal[] {
  const totals = new Map<number, CategoryTotal>();
  for (const a of activities) {
    const cat = a.category ?? UNCATEGORIZED;
    const minutes = durationMinutes(a.start_time, a.end_time);
    if (minutes <= 0) continue;
    const entry = totals.get(cat.id);
    if (entry) entry.duration += minutes;
    else totals.set(cat.id, { id: cat.id, name: cat.name, color: cat.color, duration: minutes });
  }
  return [...totals.values()].sort((a, b) => b.duration - a.duration);
}

export function totalMinutes(items: { duration: number }[]): number {
  return items.reduce((sum, i) => sum + i.duration, 0);
}
