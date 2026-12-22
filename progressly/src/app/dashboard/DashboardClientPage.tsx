'use client';

/**
 * Home, top to bottom:
 *   1. Today vs target (+ study buddies' bars)   2. One Start button (subject chips)
 *   3. Today's sessions (collapsed)               4. 7-day streak strip -> full 100-day grid in a sheet
 * Everything else (pie chart, rings, quick stats, calendar) lives in Analytics.
 *
 * Data fetching and mutations are unchanged: useDashboard(), logActivity(),
 * /api/end-day, /api/challenges. This file only arranges the new presentation.
 */

import { useState, useEffect, useMemo, useRef } from 'react';
import dynamic from 'next/dynamic';
import useSWR, { useSWRConfig } from 'swr';
import { parseISO, addDays, format } from 'date-fns';
import { Moon, Target } from 'lucide-react';

// NOT RENDERED ON PURPOSE: DailyCoachInsight (needs a real AI endpoint), PatternInsights
// (pattern detection is never run) and VoiceLogging (not functional yet). Keep them
// out of this page until those features are finished - see MIGRATION_PLAN.md.
import { DashboardLoading } from './_components/DashboardLoading';
import { TodayHeader } from './_components/TodayHeader';
import { FocusTimer } from './_components/FocusTimer';
import { TodayTimeline } from './_components/TodayTimeline';
import { StudyOverview } from './_components/StudyOverview';
import { StreakStrip } from './_components/StreakStrip';
import { StudySetupCard } from './_components/StudySetupCard';
import { InstallBanner } from '../_components/InstallBanner';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import type { TargetTab } from './_components/TargetSheet';
import { Button } from '@/components/ui/button';
import { useDashboard, useActivitiesForDate, createChallengeRequest } from '@/hooks/useDashboard';
import { useBuddies } from '@/hooks/useStudy';
import { useUser } from '@/components/AuthProvider';
import { apiFetch, fetcher } from '@/lib/fetcher';
import { isStudyCategory, studiedMinutes, studyTargetMinutes, studySetupPrefill, isFirstRun, isNonStudyName, DEFAULT_QUICK_SUBJECTS, type SetupPrefill } from '@/lib/study';
import { newBuddyNames } from '@/lib/buddies';
import { useToast } from '@/hooks/use-toast';
import { PushPrompt } from './_components/PushPrompt';
import { requestPushOffer } from '@/lib/push/client';
import { addDays as addCalendarDays, diffDays } from '@/lib/time';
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

// Sheets and dialogs are not needed for the first paint: they load (as separate chunks) the first time they open.
const ChallengeSetup = dynamic(() => import('./_components/ChallengeSetup').then((m) => m.ChallengeSetup), { ssr: false });
const EndOfDaySummary = dynamic(() => import('./_components/EndOfDaySummary').then((m) => m.EndOfDaySummary), { ssr: false });
const HundredDayGrid = dynamic(() => import('./_components/HundredDayGrid').then((m) => m.HundredDayGrid), { ssr: false });
const QuickSetup = dynamic(() => import('./_components/QuickSetup').then((m) => m.QuickSetup), { ssr: false });
const TargetSheet = dynamic(() => import('./_components/TargetSheet').then((m) => m.TargetSheet), { ssr: false });
const BuddiesSheet = dynamic(() => import('./_components/BuddiesSheet').then((m) => m.BuddiesSheet), { ssr: false });
const DaySummarySheet = dynamic(() => import('./_components/DaySummarySheet').then((m) => m.DaySummarySheet), { ssr: false });
const AddSessionSheet = dynamic(() => import('./_components/AddSessionSheet').then((m) => m.AddSessionSheet), { ssr: false });

/** True from the first time `flag` is true: lets a lazy sheet mount on first open and then stay mounted (so it can animate closed). */
function useEverTrue(flag: boolean): boolean {
  const [ever, setEver] = useState(flag);
  useEffect(() => {
    if (flag) setEver(true);
  }, [flag]);
  return ever || flag;
}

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
  const [showQuickSetup, setShowQuickSetup] = useState(false);
  const [quickMode, setQuickMode] = useState<'default' | 'attach' | 'new'>('default');
  const [showAllDays, setShowAllDays] = useState(false);
  const [showBuddies, setShowBuddies] = useState(false);
  const [targetSheet, setTargetSheet] = useState<TargetTab | null>(null);
  const [runningSession, setRunningSession] = useState<{ name: string; startTime: string } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const mountQuick = useEverTrue(showQuickSetup);
  const mountTarget = useEverTrue(targetSheet !== null);
  const mountBuddies = useEverTrue(showBuddies);
  const mountGrid = useEverTrue(showAllDays);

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

  const study = data?.study ?? null;
  const subjects = useMemo(() => study?.profile.subjects ?? [], [study]);
  const studyAvailable = data?.study_available ?? false;
  const { data: buddies, mutate: mutateBuddies, isLoading: buddiesLoading } = useBuddies(!!data && studyAvailable);
  const { toast } = useToast();

  // Arriving from an invite link: the sign-in callback already connected us ("?joined=Zayed").
  const [joinedWith, setJoinedWith] = useState<string | null>(null);
  const [firstRunOpen, setFirstRunOpen] = useState(false);
  const firstRunHandled = useRef(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const who = params.get('joined');
    if (who) {
      setJoinedWith(who.slice(0, 40));
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, []);

  // New users never see the old wizard: Quick Setup opens by itself (once).
  useEffect(() => {
    if (firstRunHandled.current || !isFirstRun(data)) return;
    if (joinedWith && buddiesLoading) return; // wait a moment for the inviter's subjects
    firstRunHandled.current = true;
    setQuickMode('default');
    setFirstRunOpen(true);
    setShowQuickSetup(true);
  }, [data, joinedWith, buddiesLoading]);

  // Existing users who accept an invite get the success line as a toast (new users see it in Quick Setup).
  const joinToasted = useRef(false);
  useEffect(() => {
    if (!joinedWith || !data || joinToasted.current || isFirstRun(data)) return;
    joinToasted.current = true;
    toast({ title: `You and ${joinedWith} are now study buddies` });
  }, [joinedWith, data, toast]);

  // The inviter hears about it: a one-time toast the next time Home loads with a new buddy.
  useEffect(() => {
    if (!buddies?.available) return;
    const KEY = 'progressly_known_buddies';
    let known: string[] | null = null;
    try {
      const raw = localStorage.getItem(KEY);
      known = raw ? (JSON.parse(raw) as string[]) : null;
    } catch {
      known = null;
    }
    const fresh = newBuddyNames(known, buddies.summaries);
    try {
      localStorage.setItem(KEY, JSON.stringify(buddies.summaries.map((b) => b.buddy_id)));
    } catch {
      /* private mode */
    }
    if (joinedWith) return; // the one who joined already saw the success message
    for (const name of fresh) {
      toast({ title: `${name} joined!`, description: 'You can now see each other\'s study time.' });
    }
  }, [buddies, joinedWith, toast]);

  // Keeps "studying now" durations and the running session's minutes fresh.
  useEffect(() => {
    const tick = () => {
      if (!document.hidden) setNow(Date.now());
    };
    const id = setInterval(tick, 30_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);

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
    // First finished session: the right moment to offer notifications (the card checks it is not already on).
    if (newActivity) requestPushOffer();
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

  const handleQuickSetupDone = async (created: ChallengeView | null) => {
    setShowQuickSetup(false);
    if (created) await afterPlanCreated(created);
    else await mutate();
    await mutateBuddies();
  };

  const refreshStudy = async () => {
    await Promise.all([mutate(), mutateBuddies()]);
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
  const liveMinutes =
    runningSession && isStudyCategory(runningSession.name, subjects)
      ? Math.max(0, Math.floor((now - Date.parse(runningSession.startTime)) / 60000))
      : 0;
  const studiedBase =
    studiedMinutes(todaysActivities, subjects) +
    studiedMinutes(optimisticActivities.filter((a) => !!a.category), subjects);
  const studied = studiedBase + liveMinutes;
  const target = study
    ? study.today_target_minutes
    : activeChallenge
      ? studyTargetMinutes(activeChallenge.commitments, effectiveDate)
      : null;
  const daysToExam = study?.profile.exam_date ? diffDays(effectiveDate, study.profile.exam_date) : null;
  const lastCategoryName =
    todaysActivities.length > 0
      ? todaysActivities.reduce((a, b) => (b.id > a.id ? b : a)).category?.name ?? null
      : null;
  const hasPlan = !!study || !!activeChallenge;
  const commitmentProgress: Record<string, CommitmentProgress> = {};

  // Without the study tables (migration not applied) the setup falls back to the full wizard.
  // An active challenge without a study profile (people who started before profiles existed) gets
  // the profile attached to it; everyone else gets the normal first-time setup.
  const startSetup = () => {
    if (!studyAvailable) return setShowChallengeSetup(true);
    setQuickMode(activeChallenge && !study ? 'attach' : 'default');
    setFirstRunOpen(false);
    setShowQuickSetup(true);
  };
  let setupPrefill: SetupPrefill = studySetupPrefill(activeChallenge, data.categories, effectiveDate, study?.profile);
  if (firstRunOpen) {
    // Suggest what the inviter studies (their subject names are already visible to buddies).
    const theirs = (buddies?.summaries ?? []).flatMap((b) => b.subjects_today).filter((s) => !isNonStudyName(s));
    const unique = Array.from(new Set(theirs));
    setupPrefill = { hours: 6, examDate: '', subjects: unique.length > 0 ? unique.slice(0, 5) : DEFAULT_QUICK_SUBJECTS };
  }

  return (
    <div className="mx-auto w-full max-w-xl px-4 pb-8 pt-4 md:px-6 md:pt-10">
      <div className="space-y-3">
        <InstallBanner />

        <TodayHeader
          firstName={study?.profile.display_name?.split(' ')[0] || firstName}
          timeZone={data.timezone}
          dayNumber={dayNumber}
          totalDays={activeChallenge?.duration_days ?? 100}
          challengeCompleted={!!completedChallenge}
          streak={data.stats?.current_streak ?? 0}
          onEndDay={() => setShowEndDaySheet(true)}
        />

        <PushPrompt />

        <StudySetupCard data={data} onStart={startSetup} />

        {hasPlan ? (
          <StudyOverview
            studiedMinutes={studied}
            targetMinutes={target}
            daysToExam={daysToExam}
            buddies={buddies?.summaries ?? []}
            buddiesAvailable={studyAvailable && !!study}
            runningNow={liveMinutes > 0 || (!!runningSession && isStudyCategory(runningSession.name, subjects))}
            onEditTarget={() => (study ? setTargetSheet('today') : startSetup())}
            onOpenBuddies={() => setShowBuddies(true)}
          />
        ) : (
          <section className="rounded-3xl bg-surface p-5 shadow-[inset_0_0_0_1px_var(--line)]">
            <h2 className="text-lg font-extrabold text-ink">Study every day. Fill 100 squares.</h2>
            <p className="mt-1 text-sm text-ink-muted">
              Pick your subjects and a daily target. Takes 20 seconds, and you can study with friends.
            </p>
            <Button variant="secondary" className="mt-4 w-full" size="lg" onClick={startSetup}>
              <Target aria-hidden="true" />
              {completedChallenge ? 'Start a new 100 days' : 'Set up my study plan'}
            </Button>
          </section>
        )}

        <FocusTimer
          categories={sortedCategories}
          selectedDate={parseISO(effectiveDate)}
          lastEndTime={lastEndTime}
          onActivityLogged={handleActivityLogged}
          addOptimisticActivity={addOptimisticActivity}
          onAddPastSession={() => setAddSessionDate(effectiveDate)}
          onLogGap={() => setAddSessionDate(effectiveDate)}
          subjects={subjects}
          showNonStudy={study?.profile.show_non_study ?? false}
          lastCategoryName={lastCategoryName}
          onRunningChange={setRunningSession}
        />

        <TodayTimeline
          activities={todaysActivities as unknown as ActivityReadWithCategory[]}
          optimisticActivities={optimisticActivities}
          isLoading={false}
          onActivityUpdated={() => mutate()}
          onStartTimer={scrollToTimer}
        />

        <StreakStrip
          challenge={challenge}
          effectiveDate={effectiveDate}
          streak={data.stats?.current_streak ?? 0}
          onOpenAll={() => setShowAllDays(true)}
        />
      </div>

      {mountGrid && (
      <BottomSheet
        open={showAllDays}
        onOpenChange={setShowAllDays}
        title={`Your ${challenge?.duration_days ?? 100} days`}
        description="Tap a day to see what you studied."
      >
        <HundredDayGrid
          challenge={challenge}
          effectiveDate={effectiveDate}
          onSelectDay={(date, dayNumber) => {
            setShowAllDays(false);
            setSummary({ date, dayNumber });
          }}
          onStartChallenge={() => {
            setShowAllDays(false);
            startSetup();
          }}
          bare
        />
      </BottomSheet>
      )}

      {mountQuick && (
      <QuickSetup
        open={showQuickSetup}
        onOpenChange={setShowQuickSetup}
        displayName={study?.profile.display_name || firstName}
        onDone={handleQuickSetupDone}
        mode={quickMode}
        firstRun={firstRunOpen}
        welcome={joinedWith ? `You and ${joinedWith} are now study buddies` : null}
        initial={setupPrefill}
        onAdvanced={() => {
          setShowQuickSetup(false);
          setShowChallengeSetup(true);
        }}
      />
      )}

      {study && mountTarget && (
        <TargetSheet
          open={targetSheet !== null}
          onOpenChange={(o) => !o && setTargetSheet(null)}
          initialTab={targetSheet ?? 'today'}
          todayDate={effectiveDate}
          tomorrowDate={addCalendarDays(effectiveDate, 1)}
          todayMinutes={study.today_target_minutes}
          tomorrowMinutes={study.tomorrow_target_minutes}
          onSaved={refreshStudy}
        />
      )}

      {mountBuddies && (
        <BuddiesSheet
          open={showBuddies}
          onOpenChange={setShowBuddies}
          buddies={buddies}
          showLiveStatus={study?.profile.show_live_status ?? true}
          displayName={(study?.profile.display_name || firstName).split(' ')[0]}
          dayNumber={dayNumber}
          studiedMinutes={studied}
          onChanged={refreshStudy}
        />
      )}

      {!!summary && (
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
      )}

      {!!addSessionDate && (
      <AddSessionSheet
        open={!!addSessionDate}
        onOpenChange={(o) => !o && setAddSessionDate(null)}
        date={addSessionDate ?? effectiveDate}
        categories={sortedCategories}
        lastEndTime={addSessionDate === effectiveDate ? lastEndTime : undefined}
        onActivityLogged={handleActivityLogged}
        addOptimisticActivity={addOptimisticActivity}
      />
      )}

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

      {showChallengeSetup && (
      <ChallengeSetup
        isOpen={showChallengeSetup}
        onClose={() => setShowChallengeSetup(false)}
        onComplete={async (input) => {
          const created = await createChallengeRequest(input);
          await afterPlanCreated(created);
        }}
        categories={sortedCategories}
      />
      )}

      {activeChallenge && showEndOfDay && (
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
