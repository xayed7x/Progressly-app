/**
 * DayLogSection
 * Everything needed to LOG and REVIEW a day: Quick Log / Manual Entry tabs,
 * the day selector, the day's activity list and the summary chart.
 *
 * It is rendered with or without an active challenge - logging time never
 * depends on having a challenge.
 */
'use client';

import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { ActivityReadWithCategory, Category, PieChartData } from '@/lib/types';
import ActivityLogger from './ActivityLogger';
import { ActivitiesWrapper } from './ActivitiesWrapper';
import { DailySummaryChart } from './DailySummaryChart';
import { DaySelector } from './DaySelector';
import { QuickTapLogging } from './QuickTapLogging';

interface DayLogSectionProps {
  categories: Category[];
  selectedDate: Date;
  lastEndTime?: string;
  activities: ActivityReadWithCategory[];
  optimisticActivities: ActivityReadWithCategory[];
  isLoadingActivities: boolean;
  pieChartData: PieChartData[];
  onActivityLogged: (activity?: ActivityReadWithCategory) => void;
  addOptimisticActivity: (activity: ActivityReadWithCategory) => void;
  onActivityUpdated: () => void;
  // Day navigation
  onPreviousClick: () => void;
  onNextClick: () => void;
  onEndDay: () => Promise<void>;
  isPreviousDisabled: boolean;
  isNextDisabled: boolean;
  isDayEnded: boolean;
}

export function DayLogSection({
  categories,
  selectedDate,
  lastEndTime,
  activities,
  optimisticActivities,
  isLoadingActivities,
  pieChartData,
  onActivityLogged,
  addOptimisticActivity,
  onActivityUpdated,
  onPreviousClick,
  onNextClick,
  onEndDay,
  isPreviousDisabled,
  isNextDisabled,
  isDayEnded,
}: DayLogSectionProps) {
  const [activeLogTab, setActiveLogTab] = useState<'quick' | 'manual'>('quick');

  return (
    <div className="space-y-6 w-full">
      {/* Log Center (Animated Tabs) */}
      <div className="w-full">
        <div className="grid w-full grid-cols-2 mb-4 bg-white/5 border border-white/10 p-1 rounded-lg relative">
          <div className="absolute inset-1 flex pointer-events-none">
            <div
              className={`w-1/2 h-full transition-transform duration-300 ease-out ${
                activeLogTab === 'manual' ? 'translate-x-full' : 'translate-x-0'
              }`}
            >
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
                  onSwitchToManual={() => setActiveLogTab('manual')}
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
        selectedDate={selectedDate}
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
    </div>
  );
}
