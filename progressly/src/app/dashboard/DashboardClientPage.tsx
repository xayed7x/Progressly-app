'use client';

/**
 * Home: four blocks only.
 *   1. Today header   2. Focus timer   3. Today's timeline   4. 100-day grid
 * Everything else (pie chart, rings, quick stats, calendar) lives in Analytics.
 *
 * Data fetching and mutations are unchanged: useDashboard(), logActivity(),
 * /api/end-day, /api/challenges. This file only arranges the new presentation.
 */

import { useState, useEffect, useMemo } from 'react';
import useSWR, { useSWRConfig } from 'swr';
import { parseISO, addDays, format } from 'date-fns';
import { Moon } from 'lucide-react';

// NOT RENDERED ON PURPOSE: DailyCoachInsight (needs a real AI endpoint), PatternInsights
// (pattern detection is never run) and VoiceLogging (not functional yet). Keep them
// out of this page until those features are finished - see MIGRATION_PLAN.md.
import { ChallengeSetup } from './_components/ChallengeSetup';
import { EndOfDaySummary } from './_components/EndOfDaySummary';
import { DashboardLoading } from './_components/DashboardLoading';
import { TodayHeader } from './_components/TodayHeader';
import { FocusTimer } from './_components/FocusTimer';
import { TodayTimeline } from './_components/TodayTimeline';
import { HundredDayGrid } from './_components/HundredDayGrid';
import { DaySummarySheet } from './_components/DaySummarySheet';
import { AddSessionSheet } from './_components/AddSessionSheet';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { useDashboard, useActivitiesForDate, createChallengeRequest } from '@/hooks/useDashboard';
import { useUser } from '@/components/AuthProvider';
import { apiFetch, fetcher } from '@/lib/fetcher';
import { studiedMinutes, studyTargetMinutes } from '@/lib/study';
import { challengeDayNumber } from '@/lib/challenge';
import type {
  ActivityDto,
  ActivityReadWithCategory,
  Category,
  ChallengeView,
  CommitmentProgress,
  DailyChallengeMetrics,
} from '@/lib/types';
import { defaultActivityCategories } from '@/lib/constants';

const DATE_FORMAT = 'yyyy-MM-dd';

export default function DashboardClientPage() {
  const user = useUser();
  const { data, isLoading, mutate } = useDashboard();
  const { mutate: globalMutate } = useSWRConfig();

  const [optimisticActivities, setOptimisticActivities] = useState<ActivityReadWithCategory[]>([]);
  const [showChallengeSetup, setShowChallengeSetup] = useState(false);
  const [showEndOfDay, setShowEndOfDay] = useState(false);
  const [showEndDaySheet, setShowEndDaySheet] = useState(false);
  const [isEndingDay, setIsEndingDay] = useState(false);
  const [addSessionDate, setAddSessionDate] = useState<string | null>(null);
  const [summary, setSummary] = useState<{ date: string; dayNumber: number } | null>(null);

  // The server decides which wake-to-wake day the user is living (in THEIR timezone).
  const effectiveDate = data?.effective_date ?? null;

  const sortedCategories = useMemo((): Category[] => {
    if (!data?.categories) return [];
    const template = defaultActivityCategories;
    const defaults = data.categories
      .filter((c) => template.includes(c.name))
      .sort((a, b) => template.indexOf(a.name) - template.indexOf(b.name));
    const custom = data.categories
      .filter((c) => !template.includes(c.name))
      .sort((a, b) => a.name.localeCompare(b.name));
    return [...defaults, ...custom];
  }, [data?.categories]);

  const todaysActivities = useMemo(
    (): ActivityDto[] => (data && effectiveDate ? data.activities.filter((a) => a.effective_date === effectiveDate) : []),
    [data, effectiveDate]
  );

  // ---- the day opened from the 100-day grid ----
  const summaryInWindow = !!data && !!summary && summary.date >= data.window_start;
  const { data: olderDay, isLoading: isLoadingOlder } = useActivitiesForDate(
    summary?.date ?? null,
    !!data && !!summary && !summaryInWindow
  );
  const summaryActivities = useMemo((): ActivityDto[] => {
    if (!data || !summary) return [];
    return summaryInWindow ? data.activities.filter((a) => a.effective_date === summary.date) : (olderDay ?? []);
  }, [data, summary, summaryInWindow, olderDay]);

  const challenge = data?.challenge ?? null;
  const activeChallenge = challenge && challenge.state === 'active' ? challenge : null;
  const completedChallenge = challenge && challenge.state === 'completed' ? challenge : null;

  // Same SWR key as the grid, so this is a cache hit.
  const { data: metrics } = useSWR<DailyChallengeMetrics[]>(
    challenge ? `/api/challenges/${challenge.id}/metrics` : null,
    fetcher
  );
  const summaryMetric = summary ? (metrics ?? []).find((m) => m.date === summary.date) ?? null : null;

  const lastEndTime = data?.last_end_time?.substring(0, 5) ?? undefined;

  // ---- actions (same behaviour as before) ----
  const handleEndDay = async () => {
    if (!effectiveDate || isEndingDay) return;
    const next = format(addDays(parseISO(effectiveDate), 1), DATE_FORMAT);
    setIsEndingDay(true);
    try {
      await apiFetch('/api/end-day', { method: 'POST', body: JSON.stringify({ new_effective_date: next }) });
      await mutate();
      setShowEndDaySheet(false);
    } catch (error) {
      console.error('Failed to save End Day:', error);
    } finally {
      setIsEndingDay(false);
    }
  };

  const addOptimisticActivity = (activity: ActivityReadWithCategory) => {
    setOptimisticActivities((prev) => [activity, ...prev]);
  };

  const handleActivityLogged = (newActivity?: ActivityReadWithCategory) => {
    setOptimisticActivities([]);
    if (data && newActivity && typeof newActivity.id === 'number') {
      mutate(
        {
          ...data,
          activities: [...data.activities, newActivity as unknown as ActivityDto],
          last_end_time: newActivity.end_time,
        },
        { revalidate: true }
      );
    } else {
      mutate();
    }
  };

  /** After a plan is created: close the modal, show the new challenge now, then refresh everything. */
  const afterPlanCreated = async (created: ChallengeView) => {
    setShowChallengeSetup(false);
    if (data) await mutate({ ...data, challenge: created, stats: null, today_metrics: null }, { revalidate: false });
    await Promise.all([
      mutate(),
      globalMutate((key) => typeof key === 'string' && key.startsWith('/api/challenges/')),
    ]);
  };

  const scrollToTimer = () => {
    document.getElementById('focus-timer')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  if (isLoading || !data || !effectiveDate) {
    return <DashboardLoading />;
  }

  const displayName: string = user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'there';
  const firstName = displayName.split(' ')[0];

  const dayNumber = activeChallenge ? challengeDayNumber(activeChallenge, effectiveDate) : null;
  const studied = studiedMinutes(todaysActivities) + studiedMinutes(optimisticActivities.filter((a) => !!a.category));
  const target = activeChallenge ? studyTargetMinutes(activeChallenge.commitments, effectiveDate) : null;
  const commitmentProgress: Record<string, CommitmentProgress> = {};

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-8 pt-6 md:px-8 md:pt-10">
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-10">
        <div className="space-y-6">
          <TodayHeader
            firstName={firstName}
            timeZone={data.timezone}
            dayNumber={dayNumber}
            totalDays={activeChallenge?.duration_days ?? 100}
            challengeCompleted={!!completedChallenge}
            studiedMinutes={studied}
            targetMinutes={target}
            onEndDay={() => setShowEndDaySheet(true)}
            onStartChallenge={() => setShowChallengeSetup(true)}
          />

          <FocusTimer
            categories={sortedCategories}
            selectedDate={parseISO(effectiveDate)}
            lastEndTime={lastEndTime}
            onActivityLogged={handleActivityLogged}
            addOptimisticActivity={addOptimisticActivity}
            onAddPastSession={() => setAddSessionDate(effectiveDate)}
            onLogGap={() => setAddSessionDate(effectiveDate)}
          />

          <TodayTimeline
            activities={todaysActivities as unknown as ActivityReadWithCategory[]}
            optimisticActivities={optimisticActivities}
            isLoading={false}
            onActivityUpdated={() => mutate()}
            onStartTimer={scrollToTimer}
          />
        </div>

        <div className="mt-6 lg:sticky lg:top-8 lg:mt-0">
          <HundredDayGrid
            challenge={challenge}
            effectiveDate={effectiveDate}
            onSelectDay={(date, dayNumber) => setSummary({ date, dayNumber })}
            onStartChallenge={() => setShowChallengeSetup(true)}
          />
        </div>
      </div>

      <DaySummarySheet
        open={!!summary}
        onOpenChange={(o) => !o && setSummary(null)}
        date={summary?.date ?? null}
        dayNumber={summary?.dayNumber ?? null}
        totalDays={challenge?.duration_days ?? 100}
        activities={summaryActivities}
        isLoading={!summaryInWindow && isLoadingOlder}
        metric={summaryMetric}
        onAddSession={(date) => setAddSessionDate(date)}
      />

      <AddSessionSheet
        open={!!addSessionDate}
        onOpenChange={(o) => !o && setAddSessionDate(null)}
        date={addSessionDate ?? effectiveDate}
        categories={sortedCategories}
        lastEndTime={addSessionDate === effectiveDate ? lastEndTime : undefined}
        onActivityLogged={handleActivityLogged}
        addOptimisticActivity={addOptimisticActivity}
      />

      <BottomSheet
        open={showEndDaySheet}
        onOpenChange={setShowEndDaySheet}
        title="End your day?"
        description="Your next session will start a fresh day."
      >
        <div className="space-y-3">
          <Button className="w-full" size="lg" onClick={handleEndDay} disabled={isEndingDay}>
            <Moon aria-hidden="true" />
            {isEndingDay ? 'Ending…' : 'End my day'}
          </Button>
          {activeChallenge && (
            <Button
              variant="secondary"
              className="w-full"
              onClick={() => {
                setShowEndDaySheet(false);
                setShowEndOfDay(true);
              }}
            >
              Write a day review first
            </Button>
          )}
        </div>
      </BottomSheet>

      <ChallengeSetup
        isOpen={showChallengeSetup}
        onClose={() => setShowChallengeSetup(false)}
        onComplete={async (input) => {
          const created = await createChallengeRequest(input);
          await afterPlanCreated(created);
        }}
        categories={sortedCategories}
      />

      {activeChallenge && (
        <EndOfDaySummary
          isOpen={showEndOfDay}
          onClose={() => setShowEndOfDay(false)}
          challenge={activeChallenge}
          date={effectiveDate}
          activities={todaysActivities as unknown as ActivityReadWithCategory[]}
          commitmentProgress={commitmentProgress}
          onComplete={() => {
            setShowEndOfDay(false);
            mutate();
          }}
        />
      )}
    </div>
  );
}
