'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { subDays, parseISO, addDays, format } from 'date-fns';

import { DayLogSection } from './_components/DayLogSection';
import { ChallengeSetup } from './_components/ChallengeSetup';
import { ChallengeDashboard } from './_components/ChallengeDashboard';
import { EndOfDaySummary } from './_components/EndOfDaySummary';
// NOT RENDERED ON PURPOSE: DailyCoachInsight (needs a real AI endpoint), PatternInsights
// (pattern detection is never run) and VoiceLogging (not functional yet). Keep them
// out of this page until those features are finished - see MIGRATION_PLAN.md.
import { DashboardLoading } from './_components/DashboardLoading';
import { useDashboard, useActivitiesForDate, createChallengeRequest } from '@/hooks/useDashboard';
import { useUser } from '@/components/AuthProvider';
import { apiFetch } from '@/lib/fetcher';
import { summarizeByCategory } from '@/lib/day-summary';
import type {
  ActivityDto,
  ActivityReadWithCategory,
  Category,
  CommitmentProgress,
  PieChartData,
} from '@/lib/types';
import { Typography } from '@/components/ui/typography';
import { defaultActivityCategories } from '@/lib/constants';

const DATE_FORMAT = 'yyyy-MM-dd';

export default function DashboardClientPage() {
  const user = useUser();
  const { data, isLoading, mutate } = useDashboard();

  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [endedDate, setEndedDate] = useState<string | null>(null);
  const [optimisticActivities, setOptimisticActivities] = useState<ActivityReadWithCategory[]>([]);
  const [showChallengeSetup, setShowChallengeSetup] = useState(false);
  const [showEndOfDay, setShowEndOfDay] = useState(false);
  const [hasInitiallyLoaded, setHasInitiallyLoaded] = useState(false);

  // The server decides which wake-to-wake day the user is living (in THEIR timezone).
  // Follow it when it changes (first load, night sleep logged, "end my day" on another
  // device) but never override a day the user navigated to themselves.
  const lastServerEffective = useRef<string | null>(null);
  useEffect(() => {
    if (data?.effective_date && data.effective_date !== lastServerEffective.current) {
      lastServerEffective.current = data.effective_date;
      setSelectedDate(parseISO(data.effective_date));
    }
  }, [data?.effective_date]);

  const selectedStr = selectedDate ? format(selectedDate, DATE_FORMAT) : (data?.effective_date ?? null);

  // Days older than the 60-day window are fetched on demand.
  const isInWindow = !!data && !!selectedStr && selectedStr >= data.window_start;
  const { data: olderDay, isLoading: isLoadingOlderDay } = useActivitiesForDate(
    selectedStr,
    !!data && !!selectedStr && !isInWindow
  );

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

  const activitiesForSelectedDate = useMemo((): ActivityReadWithCategory[] => {
    if (!data || !selectedStr) return [];
    const source: ActivityDto[] = isInWindow
      ? data.activities.filter((a) => a.effective_date === selectedStr)
      : (olderDay ?? []);
    return source;
  }, [data, selectedStr, isInWindow, olderDay]);

  // Same function the server uses for summaries and the AI context.
  const pieChartData = useMemo(
    (): PieChartData[] =>
      summarizeByCategory(activitiesForSelectedDate).map((c) => ({
        id: c.id,
        name: c.name,
        color: c.color,
        duration: c.duration,
      })),
    [activitiesForSelectedDate]
  );

  const lastEndTime = useMemo(() => {
    if (!data) return undefined;
    if (selectedStr === data.effective_date) return data.last_end_time?.substring(0, 5) ?? undefined;
    const numeric = activitiesForSelectedDate.filter((a) => typeof a.id === 'number');
    if (numeric.length === 0) return undefined;
    return numeric.reduce((a, b) => ((b.id as number) > (a.id as number) ? b : a)).end_time.substring(0, 5);
  }, [data, selectedStr, activitiesForSelectedDate]);

  // ---- navigation ----
  const isNextDisabled = !data || !selectedStr || selectedStr >= data.today;
  const isPreviousDisabled = !selectedDate; // unlimited history

  const handleGoToPreviousDay = () => {
    if (selectedDate) setSelectedDate(subDays(selectedDate, 1));
  };
  const handleGoToNextDay = () => {
    if (!isNextDisabled && selectedDate) setSelectedDate(addDays(selectedDate, 1));
  };

  // Manual day advancement - for when the user forgets to log sleep.
  const handleEndDay = async () => {
    if (!selectedDate) return;
    const endedStr = format(selectedDate, DATE_FORMAT);
    const nextDay = addDays(selectedDate, 1);
    setEndedDate(endedStr);
    setSelectedDate(nextDay);
    try {
      await apiFetch('/api/end-day', {
        method: 'POST',
        body: JSON.stringify({ new_effective_date: format(nextDay, DATE_FORMAT) }),
      });
      mutate();
    } catch (error) {
      console.error('Failed to save End Day:', error);
    }
  };

  // ---- logging ----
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
    // If it was a night sleep, the server's effective date moves on and the effect
    // above carries the selected day with it.
  };

  // ---- loading ----
  const isInitialLoadComplete = !isLoading && !!data;
  useEffect(() => {
    if (isInitialLoadComplete && !hasInitiallyLoaded) setHasInitiallyLoaded(true);
  }, [isInitialLoadComplete, hasInitiallyLoaded]);

  if (!hasInitiallyLoaded && !isInitialLoadComplete) {
    return <DashboardLoading />;
  }

  const displayName = user?.user_metadata?.full_name || user?.email || 'Achiever';
  const challenge = data?.challenge ?? null;
  const activeChallenge = challenge && challenge.state === 'active' ? challenge : null;
  const completedChallenge = challenge && challenge.state === 'completed' ? challenge : null;

  // The logging UI is shown with OR without a challenge.
  const logSection = (
    <DayLogSection
      categories={sortedCategories}
      selectedDate={selectedDate ?? new Date()}
      lastEndTime={lastEndTime}
      activities={activitiesForSelectedDate}
      optimisticActivities={optimisticActivities}
      isLoadingActivities={isLoading || (!isInWindow && isLoadingOlderDay)}
      pieChartData={pieChartData}
      onActivityLogged={handleActivityLogged}
      addOptimisticActivity={addOptimisticActivity}
      onActivityUpdated={() => mutate()}
      onPreviousClick={handleGoToPreviousDay}
      onNextClick={handleGoToNextDay}
      onEndDay={handleEndDay}
      isPreviousDisabled={isPreviousDisabled}
      isNextDisabled={isNextDisabled}
      isDayEnded={endedDate === selectedStr}
    />
  );

  const commitmentProgress: Record<string, CommitmentProgress> = {};

  return (
    <main className="min-h-screen bg-black text-white relative overflow-hidden">
      {/* Background Elements */}
      <div className="absolute top-0 left-0 w-full h-full overflow-hidden z-0 pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-accent/20 rounded-full blur-[100px]" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-blue-500/20 rounded-full blur-[100px]" />
      </div>

      <div className="container mx-auto px-4 py-4 relative z-10">
        <div className="flex flex-col items-center justify-center gap-y-8">
          <Typography
            variant="h3"
            className="text-center bg-gradient-to-r from-accent to-blue-500 bg-clip-text text-transparent"
          >
            Welcome back, {displayName.split(' ')[0]}!
          </Typography>

          {activeChallenge && data ? (
            <div className="w-full max-w-lg space-y-4">
              <ChallengeDashboard
                challenge={activeChallenge}
                stats={data.stats}
                selectedDateStr={selectedStr ?? data.effective_date}
                today={data.today}
                activities={activitiesForSelectedDate}
                onOpenEndOfDay={() => setShowEndOfDay(true)}
                onOpenCoach={() => (window.location.href = '/chat')}
              >
                {logSection}
              </ChallengeDashboard>
            </div>
          ) : (
            <div className="w-full max-w-lg space-y-8">
              {completedChallenge ? (
                <div className="w-full p-6 bg-gradient-to-r from-green-500/10 to-blue-500/10 rounded-xl border border-green-500/20 text-center">
                  <Typography variant="h2" className="mb-2">🎉 Challenge complete!</Typography>
                  <Typography variant="body-sm" color="muted" className="mb-1">
                    You finished &quot;{completedChallenge.name}&quot; — all {completedChallenge.duration_days} days.
                  </Typography>
                  {data?.stats && (
                    <Typography variant="body-sm" color="muted" className="mb-4">
                      Longest streak: {data.stats.longest_streak} days · Consistency{' '}
                      {Math.round(data.stats.cumulative_consistency_rate)}%
                    </Typography>
                  )}
                  <button
                    onClick={() => setShowChallengeSetup(true)}
                    className="px-6 py-3 bg-primary text-primary-foreground rounded-lg font-medium hover:opacity-90 transition-opacity"
                  >
                    🎯 Start a new challenge
                  </button>
                </div>
              ) : (
                <div className="w-full p-6 bg-gradient-to-r from-primary/10 to-blue-500/10 rounded-xl border border-primary/20 text-center">
                  <Typography variant="h2" className="mb-2">Start Your Challenge</Typography>
                  <Typography variant="body-sm" color="muted" className="mb-4">
                    Transform your habits with a 100-day consistency challenge
                  </Typography>
                  <button
                    onClick={() => setShowChallengeSetup(true)}
                    className="px-6 py-3 bg-primary text-primary-foreground rounded-lg font-medium hover:opacity-90 transition-opacity"
                  >
                    🎯 Create Challenge
                  </button>
                </div>
              )}

              {/* Logging UI, day selector and activity list work without a challenge. */}
              {logSection}
            </div>
          )}
        </div>
      </div>

      {/* Challenge Setup Modal */}
      <ChallengeSetup
        isOpen={showChallengeSetup}
        onClose={() => setShowChallengeSetup(false)}
        onComplete={async (input) => {
          await createChallengeRequest(input);
          setShowChallengeSetup(false);
          mutate();
        }}
        categories={sortedCategories}
      />

      {/* End of Day Summary Modal */}
      {activeChallenge && selectedStr && (
        <EndOfDaySummary
          isOpen={showEndOfDay}
          onClose={() => setShowEndOfDay(false)}
          challenge={activeChallenge}
          date={selectedStr}
          activities={activitiesForSelectedDate}
          commitmentProgress={commitmentProgress}
          onComplete={() => {
            setShowEndOfDay(false);
            mutate();
          }}
        />
      )}
    </main>
  );
}
