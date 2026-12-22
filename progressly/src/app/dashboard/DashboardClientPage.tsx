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
import { Moon, Sparkles, Target } from 'lucide-react';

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
import { useDashboard, useActivitiesForDate } from '@/hooks/useDashboard';
import { useBuddies, useWeeklyRanking, updateStudyProfile } from '@/hooks/useStudy';
import { WeeklyRankingCard } from './_components/WeeklyRankingCard';
import { useUser } from '@/components/AuthProvider';
import { apiFetch, fetcher } from '@/lib/fetcher';
import { isStudyCategory, studiedMinutes, studyTargetMinutes, studySetupPrefill, isFirstRun, DEFAULT_QUICK_SUBJECTS, type SetupPrefill } from '@/lib/study';
import { newBuddyNames, resolveDisplayName } from '@/lib/buddies';
import { trackAppOpen, trackNotificationTap } from '@/lib/track';
import { useToast } from '@/hooks/use-toast';
import { PushPrompt } from './_components/PushPrompt';
import { requestPushOffer } from '@/lib/push/client';
import { addDays as addCalendarDays, diffDays } from '@/lib/time';
import { challengeDayNumber } from '@/lib/challenge';
import type {
  ActivityDto,
  ActivityReadWithCategory,
  ChallengeView,
  DailyChallengeMetrics,
} from '@/lib/types';

const DATE_FORMAT = 'yyyy-MM-dd';

// Sheets and dialogs are not needed for the first paint: they load (as separate chunks) the first time they open.
const HundredDayGrid = dynamic(() => import('./_components/HundredDayGrid').then((m) => m.HundredDayGrid), { ssr: false });
const QuickSetup = dynamic(() => import('./_components/QuickSetup').then((m) => m.QuickSetup), { ssr: false });
const TargetSheet = dynamic(() => import('./_components/TargetSheet').then((m) => m.TargetSheet), { ssr: false });
const PlanSheet = dynamic(() => import('./_components/PlanSheet').then((m) => m.PlanSheet), { ssr: false });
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

  const [showEndDaySheet, setShowEndDaySheet] = useState(false);
  const [isEndingDay, setIsEndingDay] = useState(false);
  const [addSessionDate, setAddSessionDate] = useState<string | null>(null);
  const [summary, setSummary] = useState<{ date: string; dayNumber: number } | null>(null);
  const [showQuickSetup, setShowQuickSetup] = useState(false);
  const [quickMode, setQuickMode] = useState<'default' | 'attach' | 'new'>('default');
  const [showAllDays, setShowAllDays] = useState(false);
  const [showBuddies, setShowBuddies] = useState(false);
  const [showPlan, setShowPlan] = useState(false);
  const [targetSheet, setTargetSheet] = useState<TargetTab | null>(null);
  const [runningSession, setRunningSession] = useState<{ name: string; startTime: string } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const mountQuick = useEverTrue(showQuickSetup);
  const mountTarget = useEverTrue(targetSheet !== null);
  const mountBuddies = useEverTrue(showBuddies);
  const mountGrid = useEverTrue(showAllDays);

  // The server decides which wake-to-wake day the user is living (in THEIR timezone).
  const effectiveDate = data?.effective_date ?? null;

  // The server only sends study subjects (never life categories).
  const studyCategories = data?.categories ?? [];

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
  const hasBuddies = !!buddies?.available && buddies.summaries.length > 0;
  const { data: ranking, mutate: mutateRanking } = useWeeklyRanking(hasBuddies);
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
    trackAppOpen();
    trackNotificationTap();
  }, []);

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

  // A missing or unreadable (e.g. non-Latin) saved name falls back to the Google account's first name, once.
  const healedName = useRef(false);
  useEffect(() => {
    const saved = data?.study?.profile;
    if (!saved || healedName.current) return;
    const google = (user?.user_metadata?.full_name || user?.user_metadata?.name) as string | undefined;
    const fixed = resolveDisplayName(saved.display_name, google);
    healedName.current = true;
    if (fixed && fixed !== saved.display_name.trim()) {
      updateStudyProfile({ display_name: fixed }).then(() => mutate()).catch(() => {});
    }
  }, [data, user, mutate]);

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

  const handleActivityLogged = (newActivity?: ActivityReadWithCategory) => {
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
    await Promise.all([mutateBuddies(), mutateRanking()]);
  };

  const refreshStudy = async () => {
    await Promise.all([mutate(), mutateBuddies(), mutateRanking()]);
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
  const studiedBase = studiedMinutes(todaysActivities, subjects);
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

  // Without the study tables (migration not applied) the setup falls back to the full wizard.
  // An active challenge without a study profile (people who started before profiles existed) gets
  // the profile attached to it; everyone else gets the normal first-time setup.
  const startSetup = () => {
    setQuickMode(activeChallenge && !study ? 'attach' : 'default');
    setFirstRunOpen(false);
    setShowQuickSetup(true);
  };
  let setupPrefill: SetupPrefill = studySetupPrefill(activeChallenge, data.categories, effectiveDate, study?.profile);
  if (firstRunOpen) {
    // Suggest what the inviter studies (their subject names are already visible to buddies).
    const theirs = (buddies?.summaries ?? []).flatMap((b) => b.subjects_today);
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
          canEndDay={effectiveDate <= data.today}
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
            now={now}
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

        {hasPlan && hasBuddies && <WeeklyRankingCard ranking={ranking} onOpen={() => setShowBuddies(true)} />}

        <FocusTimer
          categories={studyCategories}
          selectedDate={parseISO(effectiveDate)}
          lastEndTime={lastEndTime}
          onActivityLogged={handleActivityLogged}
          onAddPastSession={() => setAddSessionDate(effectiveDate)}
          onLogGap={() => setAddSessionDate(effectiveDate)}
          subjects={subjects}
          lastCategoryName={lastCategoryName}
          onRunningChange={setRunningSession}
        />

        {hasPlan && (
          <Button variant="secondary" className="w-full" onClick={() => setShowPlan(true)}>
            <Sparkles aria-hidden="true" />
            Plan my day
          </Button>
        )}

        <TodayTimeline
          activities={todaysActivities as unknown as ActivityReadWithCategory[]}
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

      {showPlan && <PlanSheet open={showPlan} onOpenChange={setShowPlan} running={!!runningSession} />}

      {mountBuddies && (
        <BuddiesSheet
          open={showBuddies}
          onOpenChange={setShowBuddies}
          buddies={buddies}
          ranking={ranking}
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
        categories={studyCategories}
        lastEndTime={addSessionDate === effectiveDate ? lastEndTime : undefined}
        onActivityLogged={handleActivityLogged}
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
        </div>
      </BottomSheet>

    </div>
  );
}
