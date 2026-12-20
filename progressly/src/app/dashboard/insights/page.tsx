'use client';

import useSWR from 'swr';
import { parseISO } from 'date-fns';
import { DailySummaryChart, ChartSkeleton } from '../_components/DailySummaryChart';
import { PieChartData } from '@/lib/types';
import { fetcher } from '@/lib/fetcher';

interface SummaryResponse {
  date: string;
  items: { category_id: number; category_name: string; category_color: string; total_duration_minutes: number }[];
}

export default function InsightsPage() {
  // "today" is resolved on the server in the user's timezone.
  const { data, isLoading } = useSWR<SummaryResponse>('/api/summary/daily/today', fetcher);

  const chartData: PieChartData[] | undefined = data?.items.map((item) => ({
    id: item.category_id,
    name: item.category_name,
    duration: item.total_duration_minutes,
    color: item.category_color,
  }));

  return (
    <div className="container mx-auto p-4 md:p-8">
      <h1 className="text-4xl font-serif text-secondary mb-2">Your Insights</h1>
      <p className="text-secondary mb-8">
        A visual summary of how you invest your time.
      </p>

      <div className="max-w-4xl mx-auto">
        {isLoading || !chartData || !data ? (
          <ChartSkeleton />
        ) : (
          <DailySummaryChart selectedDate={parseISO(data.date)} data={chartData} />
        )}
      </div>
    </div>
  );
}
