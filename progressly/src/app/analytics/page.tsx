"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { StatNumber } from "@/components/ui/stat-number";
import { ProgressBar } from "@/components/ui/progress-bar";
import { ProgressRing } from "@/components/ui/progress-ring";
import { Target, TrendingUp, History, Trophy, CheckCircle2, Circle, Flame, LineChart as LineChartIcon } from "lucide-react";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar,
} from "recharts";
import { getAnalyticsOverview, getTrendsData, getComparisonData, getDailyHistory } from "./actions";
import { useDashboard } from "@/hooks/useDashboard";
import { summarizeByCategory } from "@/lib/day-summary";
import { clampPct, formatMinutes } from "@/lib/format";
import { DailySummaryChart } from "@/app/dashboard/_components/DailySummaryChart";
import { HeatmapCalendar } from "@/app/dashboard/_components/HeatmapCalendar";
import type { PieChartData } from "@/lib/types";

interface OverviewData {
  todayTotal: number;
  weekTotal: number;
  monthTotal: number;
  dailyAverage: number;
  topCategories: { name: string; duration: number }[];
  challengeProgress: { name: string; dayNumber: number; totalDays: number; percentComplete: number } | null;
  activityCount: { today: number; week: number; month: number };
}

interface TrendData {
  date: string;
  total: number;
  [key: string]: string | number;
}

interface ComparisonData {
  category: string;
  color: string;
  target: number;
  actual: number;
  percentage: number;
  difference: number;
}

interface DailyHistoryData {
  date: string;
  dayNumber: number;
  overallCompletion: number;
  hasActivity: boolean;
  commitmentDetails: Array<{
    habit: string;
    target: number | string;
    achieved: number;
    unit: string;
    isComplete: boolean;
  }>;
}

interface ChallengeInfo {
  name: string;
  totalDays: number;
  startDate: string;
  endDate: string;
}


// Chart palette: theme tokens (CSS variables), so charts follow light/dark.
const ACCENT = "rgb(var(--accent))";
const AXIS = "rgb(var(--ink-muted))";
const GRID = "rgb(var(--wash) / 0.08)";
const TOOLTIP_STYLE = { background: "rgb(var(--overlay))", border: "none", borderRadius: 12, color: "rgb(var(--ink))" } as const;

const formatDuration = formatMinutes;

const CARD = "rounded-3xl bg-surface p-5 shadow-[inset_0_0_0_1px_var(--line)]";

function SectionSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading analytics">
      <div className="grid grid-cols-2 gap-3">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[92px] rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-44 rounded-3xl" />
      <Skeleton className="h-56 rounded-3xl" />
    </div>
  );
}

export default function AnalyticsPage() {
  const [activeTab, setActiveTab] = useState("overview");
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [trends, setTrends] = useState<TrendData[]>([]);
  const [comparison, setComparison] = useState<ComparisonData[]>([]);
  const [dailyHistory, setDailyHistory] = useState<DailyHistoryData[]>([]);
  const [challengeInfo, setChallengeInfo] = useState<ChallengeInfo | null>(null);

  // Home's data (SWR cache): challenge, streaks and today's per-subject breakdown.
  const { data: home } = useDashboard();

  useEffect(() => {
    const loadData = async () => {
      setIsLoading(true);
      try {
        const [overviewRes, trendsRes, comparisonRes, historyRes] = await Promise.all([
          getAnalyticsOverview(),
          getTrendsData(30),
          getComparisonData(),
          getDailyHistory(),
        ]);
        if (overviewRes.success && overviewRes.data) setOverview(overviewRes.data);
        if (trendsRes.success && trendsRes.data) setTrends(trendsRes.data);
        if (comparisonRes.success && comparisonRes.data) setComparison(comparisonRes.data);
        if (historyRes.success && historyRes.data) {
          setDailyHistory(historyRes.data);
          if (historyRes.challenge) setChallengeInfo(historyRes.challenge);
        }
        if (!overviewRes.success) setLoadFailed(true);
      } catch (error) {
        console.error("Error loading analytics:", error);
        setLoadFailed(true);
      } finally {
        setIsLoading(false);
      }
    };
    loadData();
  }, []);

  const todayBreakdown = useMemo((): PieChartData[] => {
    if (!home) return [];
    return summarizeByCategory(home.activities.filter((a) => a.effective_date === home.effective_date)).map((c) => ({
      id: c.id, name: c.name, color: c.color, duration: c.duration,
    }));
  }, [home]);

  const challenge = home?.challenge && home.challenge.state === "active" ? home.challenge : null;
  const stats = home?.stats ?? null;
  const topMax = Math.max(1, ...(overview?.topCategories.map((c) => c.duration) ?? [1]));

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pb-8 pt-6 md:px-8 md:pt-10">
      <header className="mb-5">
        <h1 className="text-[28px] font-extrabold leading-tight tracking-tight text-ink">Analytics</h1>
        <p className="mt-1 text-sm text-ink-muted">How your study time adds up.</p>
      </header>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid w-full grid-cols-4" aria-label="Analytics sections">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
          <TabsTrigger value="trends">Trends</TabsTrigger>
          <TabsTrigger value="comparison">Targets</TabsTrigger>
        </TabsList>

        {/* ==================== OVERVIEW ==================== */}
        <TabsContent value="overview" className="space-y-4">
          {isLoading ? (
            <SectionSkeleton />
          ) : loadFailed && !overview ? (
            <Card className="rounded-3xl">
              <EmptyState
                title="Couldn't load your analytics"
                description="Check your connection and try again."
                action={<Button onClick={() => window.location.reload()}>Reload</Button>}
              />
            </Card>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: "Today", value: formatDuration(overview?.todayTotal || 0), sub: `${overview?.activityCount.today || 0} sessions`, accent: true },
                  { label: "This week", value: formatDuration(overview?.weekTotal || 0), sub: `${overview?.activityCount.week || 0} sessions` },
                  { label: "This month", value: formatDuration(overview?.monthTotal || 0), sub: `${overview?.activityCount.month || 0} sessions` },
                  { label: "Daily average", value: formatDuration(Math.round(overview?.dailyAverage || 0)), sub: "per active day" },
                ].map((m) => (
                  <Card key={m.label} className="p-4">
                    <p className="text-sm text-ink-muted">{m.label}</p>
                    <StatNumber size="md" value={m.value} accent={m.accent} className="mt-1" />
                    <p className="mt-1 text-xs text-ink-muted">{m.sub}</p>
                  </Card>
                ))}
              </div>

              {/* Challenge: progress rings + quick stats (moved off Home) */}
              {challenge ? (
                <section className={CARD} aria-labelledby="sprint-heading">
                  <div className="flex items-baseline justify-between">
                    <h2 id="sprint-heading" className="text-lg font-bold text-ink">{challenge.name}</h2>
                    <p className="tnum text-sm text-ink-muted">
                      Day <span className="font-bold text-accent-text">{challenge.progress.dayNumber}</span> of {challenge.duration_days}
                    </p>
                  </div>
                  <ProgressBar className="mt-3" value={challenge.progress.percentComplete} label="Sprint progress" />
                  <div className="mt-5 grid grid-cols-2 gap-4">
                    <div className="flex flex-col items-center gap-2">
                      <ProgressRing value={stats?.cumulative_consistency_rate ?? 0} size={92} stroke={9} label="Consistency">
                        <span className="tnum text-lg font-extrabold">{clampPct(stats?.cumulative_consistency_rate)}%</span>
                      </ProgressRing>
                      <span className="text-sm text-ink-muted">Consistency</span>
                    </div>
                    <div className="flex flex-col items-center gap-2">
                      <ProgressRing value={stats?.cumulative_diligence_rate ?? 0} size={92} stroke={9} arcClassName="stroke-ink-muted" label="Diligence">
                        <span className="tnum text-lg font-extrabold">{clampPct(stats?.cumulative_diligence_rate)}%</span>
                      </ProgressRing>
                      <span className="text-sm text-ink-muted">Diligence</span>
                    </div>
                  </div>
                  <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-line pt-4">
                    <div><dt className="flex items-center gap-1 text-xs text-ink-muted"><Flame className="h-3.5 w-3.5 text-accent-text" aria-hidden="true" />Streak</dt><dd className="tnum mt-1 text-xl font-extrabold">{stats?.current_streak ?? 0}<span className="ml-0.5 text-sm font-semibold text-ink-muted">d</span></dd></div>
                    <div><dt className="text-xs text-ink-muted">Best streak</dt><dd className="tnum mt-1 text-xl font-extrabold">{stats?.longest_streak ?? 0}<span className="ml-0.5 text-sm font-semibold text-ink-muted">d</span></dd></div>
                    <div><dt className="text-xs text-ink-muted">Days left</dt><dd className="tnum mt-1 text-xl font-extrabold">{challenge.progress.daysRemaining}</dd></div>
                  </dl>
                </section>
              ) : (
                <Card className="rounded-3xl">
                  <EmptyState
                    icon={<Trophy aria-hidden="true" />}
                    title="No 100-day sprint running"
                    description="Start one to see consistency, streaks and your daily plan here."
                    action={<Button asChild><Link href="/dashboard">Start a sprint</Link></Button>}
                  />
                </Card>
              )}

              <DailySummaryChart data={todayBreakdown} />

              <section className={CARD} aria-labelledby="top-heading">
                <h2 id="top-heading" className="mb-4 text-lg font-bold text-ink">Top subjects this week</h2>
                {overview && overview.topCategories.length > 0 ? (
                  <ul className="space-y-4">
                    {overview.topCategories.map((cat, idx) => (
                      <li key={cat.name}>
                        <div className="mb-1.5 flex items-center justify-between text-sm">
                          <span className="font-medium text-ink">{cat.name}</span>
                          <span className="tnum text-ink-muted">{formatDuration(cat.duration)}</span>
                        </div>
                        <ProgressBar value={(cat.duration / topMax) * 100} barClassName={idx === 0 ? "bg-accent" : "bg-wash/35"} label={cat.name} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState
                    title="Nothing tracked this week"
                    description="Time you log on Home will rank here."
                    action={<Button variant="secondary" asChild><Link href="/dashboard">Start studying</Link></Button>}
                  />
                )}
              </section>
            </>
          )}
        </TabsContent>

        {/* ==================== TRENDS ==================== */}
        <TabsContent value="trends" className="space-y-4">
          {isLoading ? (
            <div className="space-y-4" aria-busy="true"><Skeleton className="h-[360px] rounded-3xl" /><Skeleton className="h-[260px] rounded-3xl" /></div>
          ) : (
            <>
              <section className={CARD} aria-labelledby="trend-heading">
                <h2 id="trend-heading" className="text-lg font-bold text-ink">Last 30 days</h2>
                <p className="mb-4 text-sm text-ink-muted">Hours tracked per day</p>
                {trends.length > 0 ? (
                  <div className="h-[260px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={trends} margin={{ left: -16, right: 8, top: 8 }}>
                        <CartesianGrid stroke={GRID} vertical={false} />
                        <XAxis dataKey="date" stroke="none" tick={{ fill: AXIS, fontSize: 11 }} minTickGap={24}
                          tickFormatter={(v) => { const d = new Date(v); return `${d.getMonth() + 1}/${d.getDate()}`; }} />
                        <YAxis stroke="none" tick={{ fill: AXIS, fontSize: 11 }} tickFormatter={(v) => `${Math.round(v / 60)}h`} />
                        <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={{ color: "rgb(var(--ink))" }} itemStyle={{ color: ACCENT }}
                          formatter={(v) => [formatDuration(v as number), "Total"]} labelFormatter={(l) => new Date(l).toLocaleDateString()} />
                        <Line type="monotone" dataKey="total" stroke={ACCENT} strokeWidth={2.5} dot={false} activeDot={{ r: 5, fill: ACCENT }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <EmptyState icon={<LineChartIcon aria-hidden="true" />} title="No trend yet" description="After a few days of tracking, your 30-day line appears here." action={<Button variant="secondary" asChild><Link href="/dashboard">Start studying</Link></Button>} />
                )}
              </section>

              <section className={CARD} aria-labelledby="week-heading">
                <h2 id="week-heading" className="mb-4 text-lg font-bold text-ink">Last 7 days</h2>
                {trends.length >= 7 ? (
                  <div className="h-[200px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={trends.slice(-7)} margin={{ left: -16, right: 8, top: 8 }}>
                        <CartesianGrid stroke={GRID} vertical={false} />
                        <XAxis dataKey="date" stroke="none" tick={{ fill: AXIS, fontSize: 11 }} tickFormatter={(v) => ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][new Date(v).getDay()]} />
                        <YAxis stroke="none" tick={{ fill: AXIS, fontSize: 11 }} tickFormatter={(v) => `${Math.round(v / 60)}h`} />
                        <Tooltip cursor={{ fill: "rgb(var(--wash) / 0.05)" }} contentStyle={TOOLTIP_STYLE} itemStyle={{ color: ACCENT }} formatter={(v) => [formatDuration(v as number), "Total"]} />
                        <Bar dataKey="total" fill={ACCENT} radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <EmptyState title="Needs a full week" description={`You have ${trends.length} of 7 days tracked. Keep logging and this chart fills in.`} />
                )}
              </section>
            </>
          )}
        </TabsContent>

        {/* ==================== HISTORY ==================== */}
        <TabsContent value="history" className="space-y-4">
          {isLoading ? (
            <div className="space-y-3" aria-busy="true"><Skeleton className="h-24 rounded-3xl" /><Skeleton className="h-32 rounded-2xl" /><Skeleton className="h-32 rounded-2xl" /></div>
          ) : (
            <>
              {challenge && (
                <section className={CARD} aria-labelledby="cal-heading">
                  <h2 id="cal-heading" className="mb-4 text-lg font-bold text-ink">Challenge calendar</h2>
                  <HeatmapCalendar challengeId={challenge.id} startDate={challenge.start_date} endDate={challenge.end_date} currentDay={challenge.progress.dayNumber} today={home?.today ?? challenge.start_date} />
                </section>
              )}

              {challengeInfo && dailyHistory.length > 0 && (
                <Card className="flex items-center justify-between p-5">
                  <div>
                    <p className="font-bold text-ink">{challengeInfo.name}</p>
                    <p className="text-sm text-ink-muted">Days at 70% or more</p>
                  </div>
                  <StatNumber size="lg" accent unit="%" value={Math.round((dailyHistory.filter((d) => d.overallCompletion >= 70).length / dailyHistory.length) * 100)} />
                </Card>
              )}

              {dailyHistory.length > 0 ? (
                <ul className="space-y-3">
                  {dailyHistory.map((day) => {
                    const pct = clampPct(day.overallCompletion);
                    return (
                      <li key={day.date}>
                        <Card className="p-4">
                          <div className="mb-3 flex items-center justify-between">
                            <div>
                              <p className="font-semibold text-ink">{new Date(day.date).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}</p>
                              <p className="text-xs text-ink-muted">Day {day.dayNumber}</p>
                            </div>
                            <p className={`tnum text-2xl font-extrabold ${pct >= 70 ? "text-accent-text" : "text-ink-muted"}`}>{pct}%</p>
                          </div>
                          <ProgressBar value={pct} barClassName={pct >= 100 ? "bg-success" : pct >= 70 ? "bg-accent" : "bg-wash/35"} label={`Day ${day.dayNumber} completion`} />
                          {day.commitmentDetails.length > 0 && (
                            <ul className="mt-3 space-y-1.5">
                              {day.commitmentDetails.map((c, idx) => (
                                <li key={idx} className="flex items-center justify-between text-sm">
                                  <span className="flex items-center gap-2 text-ink">
                                    {c.isComplete ? <CheckCircle2 className="h-4 w-4 text-success" aria-label="Done" /> : <Circle className="h-4 w-4 text-ink-muted" aria-label="Not done" />}
                                    {c.habit}
                                  </span>
                                  <span className="tnum text-ink-muted">{c.achieved} / {c.target} {c.unit}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </Card>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <Card className="rounded-3xl">
                  <EmptyState
                    icon={<History aria-hidden="true" />}
                    title="No days to look back on yet"
                    description="Start a 100-day sprint and each day's result is kept here."
                    action={<Button asChild><Link href="/dashboard">Go to Home</Link></Button>}
                  />
                </Card>
              )}
            </>
          )}
        </TabsContent>

        {/* ==================== TARGETS ==================== */}
        <TabsContent value="comparison" className="space-y-4">
          {isLoading ? (
            <Skeleton className="h-72 rounded-3xl" />
          ) : (
            <section className={CARD} aria-labelledby="target-heading">
              <h2 id="target-heading" className="text-lg font-bold text-ink">Target vs actual</h2>
              <p className="mb-4 text-sm text-ink-muted">This week's daily average against your targets</p>
              {comparison.length > 0 ? (
                <ul className="space-y-5">
                  {comparison.map((item) => {
                    const pct = clampPct(item.percentage);
                    return (
                      <li key={item.category}>
                        <div className="mb-1.5 flex items-center justify-between">
                          <span className="font-medium text-ink">{item.category}</span>
                          <span className={`tnum text-sm font-bold ${pct >= 100 ? "text-success" : "text-ink"}`}>{pct}%</span>
                        </div>
                        <ProgressBar value={pct} barClassName={pct >= 100 ? "bg-success" : "bg-accent"} label={item.category} />
                        <div className="tnum mt-1.5 flex justify-between text-xs text-ink-muted">
                          <span>Actual {item.actual}h/day</span>
                          <span>Target {item.target}h/day</span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <EmptyState
                  icon={<Target aria-hidden="true" />}
                  title="No daily targets yet"
                  description="Set how long you want to study each day and you'll see how close you get."
                  action={<Button asChild><Link href="/settings#targets">Set daily targets</Link></Button>}
                />
              )}
            </section>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
