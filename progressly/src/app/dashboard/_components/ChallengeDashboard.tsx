/**
 * ChallengeDashboard Component
 * Challenge-specific part of the dashboard (header, commitments, stats, calendar).
 * The logging UI (quick tap / manual entry / day selector / activity list / chart)
 * is passed in as `children` so it renders in the same place but does not depend
 * on a challenge existing.
 */

'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Typography } from '@/components/ui/typography';
import { Button } from '@/components/ui/button';
import {
  Target,
  Calendar,
  TrendingUp,
  CheckCircle2,
  Clock,
  MessageCircle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type {
  ActivityReadWithCategory,
  ChallengeStats,
  ChallengeView,
  CommitmentProgress,
} from '@/lib/types';
import { computeDayProgress, challengeDayNumber } from '@/lib/challenge';
import { DualRingProgress } from './DualRingProgress';
import { HeatmapCalendar } from './HeatmapCalendar';

interface ChallengeDashboardProps {
  challenge: ChallengeView;
  stats: ChallengeStats | null;
  /** The day being viewed (YYYY-MM-DD). */
  selectedDateStr: string;
  /** The user's today (YYYY-MM-DD in their timezone). */
  today: string;
  /** Activities of the viewed day only. */
  activities: ActivityReadWithCategory[];
  onOpenEndOfDay: () => void;
  onOpenCoach: () => void;
  /** The logging section, rendered between commitments and the stats. */
  children?: ReactNode;
}

export function ChallengeDashboard({
  challenge,
  stats,
  selectedDateStr,
  today,
  activities,
  onOpenEndOfDay,
  onOpenCoach,
  children,
}: ChallengeDashboardProps) {
  const [showHeatmap, setShowHeatmap] = useState(false);

  // Same function the server uses to write daily_challenge_metrics.
  const dayProgress = useMemo(
    () =>
      computeDayProgress(
        challenge.commitments,
        activities.map((a) => ({
          start_time: a.start_time,
          end_time: a.end_time,
          category_id: a.category_id,
          category_name: a.category?.name ?? null,
        })),
        selectedDateStr
      ),
    [challenge.commitments, activities, selectedDateStr]
  );

  const commitmentProgress = useMemo(() => {
    const out: Record<string, CommitmentProgress> = {};
    for (const [id, s] of Object.entries(dayProgress.statuses)) {
      out[id] = {
        commitmentId: id,
        target: s.target,
        actual: typeof s.actual === 'number' ? s.actual : s.actual === 'yes' ? 1 : 0,
        percentage: s.completion_pct ?? 0,
        status: s.status,
      };
    }
    return out;
  }, [dayProgress]);

  const overallProgress = Math.round(dayProgress.overallPct);
  const consistencyRate = Math.round(stats?.cumulative_consistency_rate ?? 0);
  const diligenceRate = Math.round(stats?.cumulative_diligence_rate ?? 0);
  const currentStreak = stats?.current_streak ?? 0;

  // One shared helper, capped at duration_days.
  const dayNumber = challengeDayNumber(challenge, selectedDateStr);
  const daysRemaining = Math.max(challenge.duration_days - challenge.progress.dayNumber, 0);

  const visibleCommitments = challenge.commitments.filter(
    (c) => commitmentProgress[c.id]?.status !== 'not_applicable'
  );

  return (
    <div className="space-y-6">
      {/* Challenge Header - Hero Section */}
      <Card variant="elevated" padding="lg">
        <div className="flex items-center justify-between">
          <div>
            <Typography variant="h2" className="font-serif">{challenge.name}</Typography>
            <Typography variant="body-sm" color="muted">
              Day {dayNumber} of {challenge.duration_days}
            </Typography>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-center">
              <Typography variant="display" className="text-accent1">{overallProgress}%</Typography>
              <Typography variant="caption" color="muted">Today</Typography>
            </div>
            {currentStreak > 0 && (
              <div className="text-center px-3 py-1 bg-orange-500/10 rounded-lg border border-orange-500/20">
                <Typography variant="h3" className="text-orange-400">🔥 {currentStreak}</Typography>
                <Typography variant="caption" color="muted">Streak</Typography>
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* Today's Commitments */}
      <div className="space-y-3">
        <Typography variant="h3" as="h3" className="flex items-center gap-2">
          <Target className="w-5 h-5" />
          Today&apos;s Commitments
        </Typography>

        <div className="grid gap-3">
          {visibleCommitments.map((commitment) => {
            const progress = commitmentProgress[commitment.id];
            const isComplete = progress?.status === 'complete';

            return (
              <Card
                key={commitment.id}
                hoverable
                className={`transition-all ${isComplete ? 'bg-green-500/10 border-green-500/20' : ''}`}
              >
                <CardContent className="py-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      {isComplete ? (
                        <CheckCircle2 className="w-5 h-5 text-green-500" />
                      ) : (
                        <Clock className="w-5 h-5 text-white/40" />
                      )}
                      <Typography variant="body" weight="medium">{commitment.habit}</Typography>
                      <span className="text-xs px-2 py-0.5 bg-white/10 rounded text-white/70">
                        {commitment.category}
                      </span>
                    </div>

                    <div className="mt-2">
                      <div className="flex items-center justify-between mb-1">
                        <Typography variant="body-sm" color="muted">
                          {commitment.target === 'complete'
                            ? (isComplete ? 'Completed' : 'Not started')
                            : `${progress?.actual || 0} / ${commitment.target} ${commitment.unit ?? 'hours'}`}
                        </Typography>
                        <Typography
                          variant="body-sm"
                          weight="bold"
                          className={isComplete ? 'text-green-500' : 'text-accent1'}
                        >
                          {progress?.percentage || 0}%
                        </Typography>
                      </div>
                      <div className="h-3 bg-white/10 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            isComplete
                              ? 'bg-green-500'
                              : (progress?.percentage || 0) > 50
                                ? 'bg-yellow-500'
                                : 'bg-accent1'
                          }`}
                          style={{ width: `${progress?.percentage || 0}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Logging UI (quick tap, manual entry, day selector, list, chart) */}
      {children}

      {/* Progress Rings & Stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <TrendingUp className="w-4 h-4" />
              Overall Progress
            </CardTitle>
          </CardHeader>
          <CardContent className="flex items-center justify-center py-4">
            <DualRingProgress
              consistencyRate={consistencyRate}
              diligenceRate={diligenceRate}
              size={150}
              strokeWidth={12}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Quick Stats</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Consistency Rate</span>
              <span className="font-medium">{consistencyRate}%</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Diligence Rate</span>
              <span className="font-medium">{diligenceRate}%</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Current Streak</span>
              <span className="font-medium">{currentStreak} days</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Days Remaining</span>
              <span className="font-medium">{daysRemaining}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Heatmap Calendar (Collapsible) */}
      <Card>
        <CardHeader className="cursor-pointer" onClick={() => setShowHeatmap(!showHeatmap)}>
          <CardTitle className="text-sm font-medium flex items-center justify-between">
            <span className="flex items-center gap-2">
              <Calendar className="w-4 h-4" />
              Challenge Calendar
            </span>
            {showHeatmap ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </CardTitle>
        </CardHeader>
        {showHeatmap && (
          <CardContent>
            <HeatmapCalendar
              challengeId={challenge.id}
              startDate={challenge.start_date}
              endDate={challenge.end_date}
              currentDay={challenge.progress.dayNumber}
              today={today}
            />
          </CardContent>
        )}
      </Card>

      {/* Action Buttons */}
      <div className="flex gap-3">
        <Button variant="outline" className="flex-1" onClick={onOpenCoach}>
          <MessageCircle className="w-4 h-4 mr-2" />
          Talk to Coach
        </Button>
        <Button className="flex-1" onClick={onOpenEndOfDay}>
          End Day Review
        </Button>
      </div>
    </div>
  );
}
