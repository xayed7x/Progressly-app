/**
 * ChallengeDashboard Component
 * Main dashboard view when user has an active challenge
 */

'use client';

import { useState, useEffect, useMemo } from 'react';
import { AnimatePresence, motion } from "framer-motion";
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Typography, BoldNumber } from '@/components/ui/typography';
import { Button } from '@/components/ui/button';
import { 
  Target, 
  Calendar, 
  TrendingUp, 
  CheckCircle2, 
  Clock, 
  Play,
  MessageCircle,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import type { 
  Challenge, 
  DailyChallengeMetrics,
  CommitmentProgress,
  ActivityReadWithCategory,
  Category,
  PieChartData
} from '@/lib/types';
import * as metricsService from '@/lib/services/metricsService';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import ActivityLogger from './ActivityLogger';
import { ActivitiesWrapper } from './ActivitiesWrapper';
import { DailySummaryChart } from './DailySummaryChart';
import { DaySelector } from './DaySelector'; // Import
import { DualRingProgress } from './DualRingProgress';
import { HeatmapCalendar } from './HeatmapCalendar';
import { QuickTapLogging } from './QuickTapLogging';

interface ChallengeDashboardProps {
  challenge: Challenge;
  todayMetrics: DailyChallengeMetrics | null;
  currentDayNumber: number;
  activities: ActivityReadWithCategory[];
  categories: Category[];
  onOpenEndOfDay: () => void;
  onOpenCoach: () => void;
  onActivityLogged: (activity?: ActivityReadWithCategory) => void;
  // Props for ActivityLogger
  lastEndTime?: string;
  addOptimisticActivity: (activity: any) => void;
  selectedDate: Date;
  // Props for ActivitiesWrapper
  optimisticActivities: ActivityReadWithCategory[];
  isLoadingActivities: boolean;
  onActivityUpdated: () => void;
  // Props for DailySummaryChart
  pieChartData: PieChartData[];
  // Props for DaySelector
  onPreviousClick: () => void;
  onNextClick: () => void;
  onEndDay: () => Promise<void>; 
  isPreviousDisabled: boolean;
  isNextDisabled: boolean;
  isDayEnded: boolean;
}

export function ChallengeDashboard({
  challenge,
  todayMetrics,
  currentDayNumber,
  activities,
  categories,
  onOpenEndOfDay,
  onOpenCoach,
  onActivityLogged,
  lastEndTime,
  addOptimisticActivity,
  selectedDate,
  optimisticActivities,
  isLoadingActivities,
  onActivityUpdated,
  pieChartData,
  // DaySelector props destruction
  onPreviousClick,
  onNextClick,
  onEndDay,
  isPreviousDisabled,
  isNextDisabled,
  isDayEnded
}: ChallengeDashboardProps) {
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [commitmentProgress, setCommitmentProgress] = useState<Record<string, CommitmentProgress>>({});
  const [activeLogTab, setActiveLogTab] = useState("manual");

  const today = new Date().toISOString().split('T')[0];

  // Calculate progress for each commitment
  useEffect(() => {
    const progress: Record<string, CommitmentProgress> = {};
    
    // Filter today's activities
    const todayActivities = activities.filter(a => 
      a.effective_date === today || a.activity_date?.split('T')[0] === today
    );

    for (const commitment of challenge.commitments) {
      const relevantActivities = todayActivities.filter(
        a => a.category?.name === commitment.category
      );

      if (commitment.target === 'complete') {
        const isComplete = relevantActivities.length > 0;
        progress[commitment.id] = {
          commitmentId: commitment.id,
          target: 'complete',
          actual: isComplete ? 1 : 0,
          percentage: isComplete ? 100 : 0,
          status: isComplete ? 'complete' : 'not_started'
        };
      } else {
        const totalMinutes = relevantActivities.reduce((sum, a) => {
          const [h1, m1] = a.start_time.split(':').map(Number);
          const [h2, m2] = a.end_time.split(':').map(Number);
          const startMin = h1 * 60 + m1;
          const endMin = h2 * 60 + m2;
          
          // Handle overnight activities (e.g., 23:00 to 01:00)
          let duration = endMin - startMin;
          if (duration < 0) {
            duration += 24 * 60; // Add 24 hours if overnight
          }
          return sum + duration;
        }, 0);
        
        const actualHours = totalMinutes / 60;
        const targetHours = commitment.target as number;
        const percentage = Math.min((actualHours / targetHours) * 100, 100);

        progress[commitment.id] = {
          commitmentId: commitment.id,
          target: targetHours,
          actual: Math.round(actualHours * 10) / 10,
          percentage: Math.round(percentage),
          status: percentage === 0 ? 'not_started' : 
                  percentage >= 100 ? 'complete' : 
                  percentage >= 50 ? 'partial' : 'in_progress'
        };
      }
    }

    setCommitmentProgress(progress);
  }, [activities, challenge.commitments, today]);

  // Overall progress calculation
  const overallProgress = useMemo(() => {
    const values = Object.values(commitmentProgress);
    if (values.length === 0) return 0;
    return Math.round(
      values.reduce((sum, p) => sum + p.percentage, 0) / values.length
    );
  }, [commitmentProgress]);

  const consistencyRate = todayMetrics?.cumulative_consistency_rate || 0;
  const diligenceRate = todayMetrics?.cumulative_diligence_rate || 0;
  const currentStreak = todayMetrics?.consecutive_completion_streak || 0;

  return (
    <div className="space-y-6">
      {/* Challenge Header */}
      {/* Challenge Header - Hero Section */}
      <div className="flex items-center justify-between px-1 py-2">
        <div className="flex items-center gap-3">
          {/* Small circular progress ring */}
          <div className="relative w-10 h-10 flex-shrink-0">
            <svg className="w-10 h-10 -rotate-90" viewBox="0 0 36 36">
              <circle cx="18" cy="18" r="15.9" fill="none" 
                stroke="rgba(255,255,255,0.1)" strokeWidth="3" />
              <circle cx="18" cy="18" r="15.9" fill="none"
                stroke="#f5c542" strokeWidth="3"
                strokeDasharray={`${overallProgress} ${100 - overallProgress}`}
                strokeLinecap="round" />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center 
              text-[9px] font-bold text-accent1">
              {overallProgress}%
            </span>
          </div>
          {/* Challenge name + day */}
          <div>
            <Typography variant="body" weight="medium" 
              className="leading-tight">{challenge.name}</Typography>
            <Typography variant="caption" color="muted">
              Day {currentDayNumber} of {challenge.duration_days}
            </Typography>
          </div>
        </div>
        {/* Streak badge — only if active */}
        {currentStreak > 0 && (
          <div className="flex items-center gap-1 px-2 py-1 
            bg-orange-500/10 rounded-full border border-orange-500/20">
            <span className="text-sm">🔥</span>
            <Typography variant="caption" className="text-orange-400 font-bold">
              {currentStreak}
            </Typography>
          </div>
        )}
      </div>

      {/* Today's Commitments - MOVED BEFORE Log Center per design-inspiration.md */}
      <div className="space-y-2">
        <Typography variant="caption" color="muted" 
          className="uppercase tracking-wider px-1">
          Today's Commitments
        </Typography>

        <div className="flex flex-col gap-2">
          {challenge.commitments.map((commitment) => {
            const progress = commitmentProgress[commitment.id];
            const isComplete = progress?.status === 'complete';
            const percentage = progress?.percentage || 0;

            return (
              <div
                key={commitment.id}
                className={`flex items-center gap-3 px-3 py-2 rounded-xl
                  border transition-all
                  ${isComplete 
                    ? 'bg-green-500/10 border-green-500/20' 
                    : 'bg-white/5 border-white/10'
                  }`}
              >
                {/* Small ring */}
                <div className="relative w-8 h-8 flex-shrink-0">
                  <svg className="w-8 h-8 -rotate-90" viewBox="0 0 36 36">
                    <circle cx="18" cy="18" r="15.9" fill="none"
                      stroke="rgba(255,255,255,0.1)" strokeWidth="4" />
                    <circle cx="18" cy="18" r="15.9" fill="none"
                      stroke={isComplete ? "#22c55e" : "#f5c542"}
                      strokeWidth="4"
                      strokeDasharray={`${percentage} ${100 - percentage}`}
                      strokeLinecap="round" />
                  </svg>
                  <span className="absolute inset-0 flex items-center 
                    justify-center text-[8px] font-bold text-white/70">
                    {percentage}%
                  </span>
                </div>

                {/* Habit name + progress text */}
                <div className="flex-1 min-w-0">
                  <Typography variant="body-sm" weight="medium" 
                    className="truncate">{commitment.habit}</Typography>
                  <Typography variant="caption" color="muted">
                    {commitment.target === 'complete'
                      ? (isComplete ? 'Completed' : 'Not started')
                      : `${progress?.actual || 0} / ${commitment.target} ${commitment.unit}`
                    }
                  </Typography>
                </div>

                {/* Category tag */}
                <span className="text-[10px] px-2 py-0.5 bg-white/10 
                  rounded-full text-white/60 flex-shrink-0">
                  {commitment.category}
                </span>

                {/* Play button */}
                {!isComplete && (
                  <Button variant="ghost" size="icon" 
                    className="w-7 h-7 text-white/40 hover:text-white 
                    hover:bg-white/10 flex-shrink-0">
                    <Play className="w-3 h-3" />
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Log Center (Animated Tabs) */}
      <div className="w-full">
        <div className="grid w-full grid-cols-2 mb-4 bg-white/5 border border-white/10 p-1 rounded-lg relative">
          {/* Animated Background */}
          <div className="absolute inset-1 flex pointer-events-none">
            <div className={`w-1/2 h-full transition-transform duration-300 ease-out ${activeLogTab === 'manual' ? 'translate-x-full' : 'translate-x-0'}`}>
              <div className="w-full h-full bg-accent1 rounded-md shadow-sm" />
            </div>
          </div>

          <button 
            onClick={() => setActiveLogTab('quick')}
            className={`relative z-10 py-1.5 text-sm font-medium transition-colors duration-200 ${
              activeLogTab === 'quick' ? 'text-primary' : 'text-muted-foreground hover:text-white'
            }`}
          >
            ⚡ Quick Log
          </button>
          <button 
            onClick={() => setActiveLogTab('manual')}
            className={`relative z-10 py-1.5 text-sm font-medium transition-colors duration-200 ${
              activeLogTab === 'manual' ? 'text-primary' : 'text-muted-foreground hover:text-white'
            }`}
          >
            📝 Manual Entry
          </button>
        </div>
        
        <div className="relative overflow-hidden min-h-[400px]">
          <AnimatePresence mode="wait">
            {activeLogTab === 'quick' ? (
              <motion.div
                key="quick"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.2 }}
              >
                <QuickTapLogging
                  categories={categories}
                  onActivityLogged={onActivityLogged}
                  addOptimisticActivity={addOptimisticActivity}
                  selectedDate={selectedDate}
                  lastEndTime={lastEndTime}
                  onSwitchToManual={() => setActiveLogTab("manual")}
                />
              </motion.div>
            ) : (
              <motion.div
                key="manual"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                transition={{ duration: 0.2 }}
              >
                 <div className="bg-transparent"> 
                   <ActivityLogger
                      categories={categories}
                      lastEndTime={lastEndTime}
                      onActivityLogged={onActivityLogged}
                      addOptimisticActivity={addOptimisticActivity}
                      selectedDate={selectedDate}
                   />
                 </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Day Selector (Navigation) */}
      <DaySelector
        selectedDate={selectedDate} // Already available
        onPreviousClick={onPreviousClick}
        onNextClick={onNextClick}
        onEndDay={onEndDay}
        isPreviousDisabled={isPreviousDisabled}
        isNextDisabled={isNextDisabled}
        isDayEnded={isDayEnded}
      />

      {/* Activities List (Visible Log) */}
      <ActivitiesWrapper
        activities={activities}
        optimisticActivities={optimisticActivities}
        isLoading={isLoadingActivities}
        selectedDate={selectedDate}
        onActivityUpdated={onActivityUpdated}
      />

      {/* Daily Summary Chart (Day Context) */}
      {isLoadingActivities ? (
        <div className="rounded-xl border bg-card text-card-foreground shadow">
          <div className="p-6 space-y-2">
            <div className="h-6 w-1/3 bg-muted animate-pulse rounded" />
            <div className="h-[300px] w-full bg-muted/20 animate-pulse rounded mt-4" />
          </div>
        </div>
      ) : (
        <DailySummaryChart data={pieChartData} selectedDate={selectedDate} />
      )}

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
              <span className="font-medium">{challenge.duration_days - currentDayNumber}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Heatmap Calendar (Collapsible) */}
      <Card>
        <CardHeader 
          className="cursor-pointer"
          onClick={() => setShowHeatmap(!showHeatmap)}
        >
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
              currentDay={currentDayNumber}
            />
          </CardContent>
        )}
      </Card>

      {/* Action Buttons */}
      <div className="flex gap-3">
        <Button 
          variant="outline" 
          className="flex-1"
          onClick={onOpenCoach}
        >
          <MessageCircle className="w-4 h-4 mr-2" />
          Talk to Coach
        </Button>
        <Button 
          className="flex-1"
          onClick={onOpenEndOfDay}
        >
          End Day Review
        </Button>
      </div>
    </div>
  );
}
