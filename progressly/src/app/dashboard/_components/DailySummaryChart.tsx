'use client';

import { useMemo } from 'react';
import { PieChart, Pie, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import type { PieChartData } from '@/lib/types';
import { isStudyCategory } from '@/lib/study';
import { formatMinutes } from '@/lib/format';
import { EmptyState } from '@/components/ui/empty-state';
import { PieChartIcon } from 'lucide-react';

// Charts speak the palette: study time is the amber accent, everything else is
// a step on a muted neutral scale. Names and durations carry the identity.
const NEUTRALS = ['#9A9AA3', '#7A7B84', '#5E5F68', '#474850', '#34353C'];

export function chartColor(name: string, neutralIndex: number): string {
  return isStudyCategory(name) ? '#F5B83D' : NEUTRALS[neutralIndex % NEUTRALS.length];
}

function useColored(data: PieChartData[]) {
  return useMemo(() => {
    let n = 0;
    return data.map((d) => ({ ...d, fill: chartColor(d.name, isStudyCategory(d.name) ? 0 : n++) }));
  }, [data]);
}

/** Donut + ranked list of where the day went. Lives in Analytics (not on Home). */
export function DailySummaryChart({ data, title = "Where today went" }: { data: PieChartData[]; title?: string }) {
  const colored = useColored(data);
  const total = colored.reduce((s, d) => s + d.duration, 0);

  return (
    <div className="rounded-3xl bg-surface p-5 shadow-[inset_0_0_0_1px_var(--line)]">
      <h2 className="mb-4 text-lg font-bold text-ink">{title}</h2>
      {total === 0 ? (
        <EmptyState
          icon={<PieChartIcon aria-hidden="true" />}
          title="Nothing tracked yet today"
          description="Log a session on Home and your breakdown shows up here."
        />
      ) : (
        <div className="flex flex-col items-center gap-5 sm:flex-row">
          <div className="h-44 w-44 shrink-0" role="img" aria-label={`Time breakdown, ${formatMinutes(total)} tracked`}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={colored} dataKey="duration" nameKey="name" innerRadius={52} outerRadius={80} paddingAngle={2} stroke="none" isAnimationActive={false}>
                  {colored.map((d) => (
                    <Cell key={d.id} fill={d.fill} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ background: '#1D2029', border: 'none', borderRadius: 12, color: '#ECEAE4' }}
                  itemStyle={{ color: '#ECEAE4' }}
                  formatter={(v) => formatMinutes(Number(v))}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="w-full space-y-2">
            {colored.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 text-sm">
                <span className="flex min-w-0 items-center gap-2 text-ink">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: d.fill }} aria-hidden="true" />
                  <span className="truncate">{d.name}</span>
                </span>
                <span className="tnum shrink-0 text-ink-muted">{formatMinutes(d.duration)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
