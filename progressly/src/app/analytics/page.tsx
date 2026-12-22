"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { StatNumber } from "@/components/ui/stat-number";
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BookOpen } from "lucide-react";
import { getStudyAnalytics } from "./actions";
import { formatMinutes } from "@/lib/format";
import { weekdayIndex } from "@/lib/time";
import type { StudyAnalytics } from "@/server/analytics";
import { cn } from "@/lib/utils";

// Chart colours are theme tokens (CSS variables), so charts follow light and dark.
const ACCENT = "rgb(var(--accent))";
const AXIS = "rgb(var(--ink-muted))";
const GRID = "rgb(var(--wash) / 0.1)";
const TARGET = "rgb(var(--streak))";
const TOOLTIP_STYLE = {
  background: "rgb(var(--overlay))",
  border: "1px solid rgb(var(--wash) / 0.12)",
  borderRadius: 12,
  color: "rgb(var(--ink))",
} as const;

const CARD = "rounded-3xl bg-surface p-5 shadow-[inset_0_0_0_1px_var(--line)]";
const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const dayShort = (date: string) => DAY_SHORT[weekdayIndex(date)];
const monthOf = (date: string) => MONTH_SHORT[Number(date.slice(5, 7)) - 1];
const hoursOf = (minutes: number) => Math.round((minutes / 60) * 10) / 10;

export default function AnalyticsPage() {
  const [data, setData] = useState<StudyAnalytics | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await getStudyAnalytics();
        if (cancelled) return;
        if (res.success) {
          setData(res.data);
          setState("ready");
        } else setState("failed");
      } catch {
        if (!cancelled) setState("failed");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-10 pt-6 md:px-6 md:pt-10">
      <header className="mb-5">
        <h1 className="text-[28px] font-extrabold leading-tight tracking-tight text-ink">Analytics</h1>
        <p className="mt-1 text-sm text-ink-muted">How your study time adds up.</p>
      </header>

      <Tabs defaultValue="week">
        <TabsList className="grid w-full grid-cols-3" aria-label="Analytics sections">
          <TabsTrigger value="week">This week</TabsTrigger>
          <TabsTrigger value="subjects">Subjects</TabsTrigger>
          <TabsTrigger value="streak">Streak</TabsTrigger>
        </TabsList>

        {state === "loading" && (
          <div className="mt-4 space-y-4" aria-busy="true" aria-label="Loading analytics">
            <div className="grid grid-cols-2 gap-3">
              <Skeleton className="h-[92px] rounded-2xl" />
              <Skeleton className="h-[92px] rounded-2xl" />
            </div>
            <Skeleton className="h-64 rounded-3xl" />
          </div>
        )}
        {state === "failed" && (
          <Card className="mt-4 rounded-3xl">
            <EmptyState
              title="Couldn't load your analytics"
              description="Check your connection and try again."
              action={<Button onClick={() => window.location.reload()}>Reload</Button>}
            />
          </Card>
        )}
        {state === "ready" && data && (
          <>
            <TabsContent value="week" className="space-y-4">
              <WeekTab data={data} />
            </TabsContent>
            <TabsContent value="subjects" className="space-y-4">
              <SubjectsTab data={data} />
            </TabsContent>
            <TabsContent value="streak" className="space-y-4">
              <StreakTab data={data} />
            </TabsContent>
          </>
        )}
      </Tabs>
    </div>
  );
}

function StartStudying({ title, description }: { title: string; description: string }) {
  return (
    <EmptyState
      icon={<BookOpen aria-hidden="true" />}
      title={title}
      description={description}
      action={
        <Button asChild>
          <Link href="/dashboard">Start studying</Link>
        </Button>
      }
    />
  );
}

// ------------------------------------------------------------------ This week
function WeekTab({ data }: { data: StudyAnalytics }) {
  const target = Math.max(0, ...data.week.map((d) => d.target));
  const rows = useMemo(
    () => data.week.map((d) => ({ ...d, label: dayShort(d.date), hours: hoursOf(d.minutes), future: d.date > data.today })),
    [data]
  );
  if (data.weekTotal === 0) {
    return (
      <Card className="rounded-3xl">
        <StartStudying title="Nothing studied this week yet" description="Your daily bars and best day show up after your first session." />
      </Card>
    );
  }
  const targetHours = hoursOf(target);
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Card className="p-4">
          <p className="text-sm text-ink-muted">Total this week</p>
          <StatNumber size="md" value={formatMinutes(data.weekTotal)} accent className="mt-1" />
        </Card>
        <Card className="p-4">
          <p className="text-sm text-ink-muted">Best day</p>
          <StatNumber size="md" value={data.bestDay ? formatMinutes(data.bestDay.minutes) : "-"} className="mt-1" />
          <p className="mt-1 text-xs text-ink-muted">{data.bestDay ? dayShort(data.bestDay.date) : ""}</p>
        </Card>
      </div>
      <section className={CARD} aria-labelledby="week-chart">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 id="week-chart" className="text-lg font-bold text-ink">Hours per day</h2>
          {target > 0 && (
            <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
              <span className="h-0.5 w-4 rounded" style={{ background: TARGET }} aria-hidden="true" />
              Target {formatMinutes(target)}
            </span>
          )}
        </div>
        <div className="h-56 w-full" role="img" aria-label={`Study hours per day this week. Total ${formatMinutes(data.weekTotal)}.`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} margin={{ top: 8, right: 4, left: -16, bottom: 0 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="label" stroke={AXIS} tickLine={false} axisLine={false} fontSize={12} />
              <YAxis stroke={AXIS} tickLine={false} axisLine={false} fontSize={12} allowDecimals={false} domain={[0, (max: number) => Math.max(Math.ceil(max), Math.ceil(targetHours))]} unit="h" />
              <Tooltip
                cursor={{ fill: "rgb(var(--wash) / 0.06)" }}
                contentStyle={TOOLTIP_STYLE}
                labelStyle={{ color: "rgb(var(--ink-muted))" }}
                formatter={(v) => [formatMinutes(Math.round(Number(v) * 60)), "Studied"]}
              />
              {target > 0 && <ReferenceLine y={targetHours} stroke={TARGET} strokeDasharray="5 4" strokeWidth={2} />}
              <Bar dataKey="hours" fill={ACCENT} radius={[6, 6, 0, 0]} maxBarSize={36} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>
    </>
  );
}

// ------------------------------------------------------------------ Subjects
function SubjectsTab({ data }: { data: StudyAnalytics }) {
  const max = Math.max(1, ...data.subjects.flatMap((s) => [s.thisWeek, s.lastWeek]));
  if (data.subjects.length === 0) {
    return (
      <Card className="rounded-3xl">
        <StartStudying title="No subjects yet" description="Time per subject, this week against last week, appears after you study." />
      </Card>
    );
  }
  return (
    <section className={CARD} aria-labelledby="subjects-chart">
      <div className="mb-4 flex items-baseline justify-between gap-2">
        <h2 id="subjects-chart" className="text-lg font-bold text-ink">Time per subject</h2>
        <span className="inline-flex items-center gap-3 text-xs text-ink-muted">
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-accent" aria-hidden="true" />This week</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-wash/30" aria-hidden="true" />Last week</span>
        </span>
      </div>
      <ul className="space-y-5">
        {data.subjects.map((s) => (
          <li key={s.name}>
            <p className="mb-1.5 truncate text-sm font-semibold text-ink">{s.name}</p>
            <Bar2 label="This week" minutes={s.thisWeek} max={max} className="bg-accent" />
            <Bar2 label="Last week" minutes={s.lastWeek} max={max} className="bg-wash/30" />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Bar2({ label, minutes, max, className }: { label: string; minutes: number; max: number; className: string }) {
  return (
    <div className="mt-1.5 flex items-center gap-3">
      <div
        className="h-2.5 flex-1 overflow-hidden rounded-full bg-wash/[0.06]"
        role="img"
        aria-label={`${label}: ${formatMinutes(minutes)}`}
      >
        <div className={cn("h-full rounded-full", className)} style={{ width: `${Math.max(minutes > 0 ? 2 : 0, (minutes / max) * 100)}%` }} />
      </div>
      <span className="tnum w-14 shrink-0 text-right text-xs text-ink-muted">{minutes > 0 ? formatMinutes(minutes) : "0m"}</span>
    </div>
  );
}

// ------------------------------------------------------------------ Streak
function cellClass(c: { minutes: number; target: number }): string {
  if (c.minutes <= 0) return "bg-wash/[0.07]";
  if (c.target > 0 && c.minutes >= c.target) return "bg-accent";
  if (c.target > 0 && c.minutes >= c.target * 0.5) return "bg-accent/60";
  return "bg-accent/30";
}

function StreakTab({ data }: { data: StudyAnalytics }) {
  // A 7-row grid, one column per week (Saturday-first like the rest of the app), months labelled on top.
  const cols = useMemo(() => {
    const first = data.streak[0]?.date;
    if (!first) return [] as { month: string | null; cells: (StudyAnalytics["streak"][number] | null)[] }[];
    const offset = (weekdayIndex(first) - weekdayIndex(data.weekStart) + 7) % 7;
    const padded: (StudyAnalytics["streak"][number] | null)[] = [...Array(offset).fill(null), ...data.streak];
    const out: { month: string | null; cells: (StudyAnalytics["streak"][number] | null)[] }[] = [];
    let lastMonth = "";
    for (let i = 0; i < padded.length; i += 7) {
      const cells = padded.slice(i, i + 7);
      const firstReal = cells.find((c) => c !== null);
      const month = firstReal ? monthOf(firstReal.date) : null;
      out.push({ month: month && month !== lastMonth ? month : null, cells });
      if (month) lastMonth = month;
    }
    return out;
  }, [data]);

  const studiedDays = data.streak.filter((c) => c.minutes > 0).length;
  let current = 0;
  for (let i = data.streak.length - 1; i >= 0; i--) {
    const c = data.streak[i];
    const hit = c.minutes > 0 && (c.target <= 0 || c.minutes >= c.target * 0.5);
    if (hit) current++;
    else if (i === data.streak.length - 1) continue; // today is not over yet
    else break;
  }
  if (studiedDays === 0) {
    return (
      <Card className="rounded-3xl">
        <StartStudying title="Your streak starts today" description="Each day you study fills one square of the last 100 days." />
      </Card>
    );
  }
  return (
    <section className={CARD} aria-labelledby="streak-grid">
      <div className="mb-4 flex items-baseline justify-between gap-2">
        <h2 id="streak-grid" className="text-lg font-bold text-ink">Last 100 days</h2>
        <p className="tnum text-sm text-ink-muted">
          <span className="font-bold text-ink">{studiedDays}</span> days studied
          {current > 0 && <> · <span className="font-bold text-ink">{current}</span> day streak</>}
        </p>
      </div>
      <div className="overflow-x-auto pb-1">
        <div className="flex w-max gap-1" role="img" aria-label={`${studiedDays} of the last 100 days studied`}>
          {cols.map((col, i) => (
            <div key={i} className="flex flex-col gap-1">
              <span className="h-4 text-[11px] font-medium leading-4 text-ink-muted">{col.month ?? ""}</span>
              {Array.from({ length: 7 }, (_, r) => {
                const c = col.cells[r];
                return c ? (
                  <span
                    key={r}
                    title={`${c.date}: ${formatMinutes(c.minutes)}`}
                    className={cn("h-4 w-4 rounded-[4px]", cellClass(c), c.date === data.today && "ring-2 ring-ink/70")}
                  />
                ) : (
                  <span key={r} className="h-4 w-4" aria-hidden="true" />
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-4 flex items-center justify-end gap-1.5 text-xs text-ink-muted">
        Less
        {["bg-wash/[0.07]", "bg-accent/30", "bg-accent/60", "bg-accent"].map((c) => (
          <span key={c} className={cn("h-3.5 w-3.5 rounded-[4px]", c)} aria-hidden="true" />
        ))}
        Target met
      </div>
    </section>
  );
}
