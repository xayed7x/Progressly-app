'use client';

import { parseISO } from 'date-fns';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import ActivityLogger from './ActivityLogger';
import type { ActivityReadWithCategory, Category } from '@/lib/types';

interface AddSessionSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The day the session belongs to (YYYY-MM-DD). */
  date: string;
  categories: Category[];
  lastEndTime?: string;
  onActivityLogged: (activity?: ActivityReadWithCategory) => void;
  addOptimisticActivity: (activity: ActivityReadWithCategory) => void;
}

export function AddSessionSheet({
  open,
  onOpenChange,
  date,
  categories,
  lastEndTime,
  onActivityLogged,
  addOptimisticActivity,
}: AddSessionSheetProps) {
  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Add past session"
      description="Log something you already did."
    >
      <ActivityLogger
        categories={categories}
        lastEndTime={lastEndTime}
        selectedDate={parseISO(date)}
        addOptimisticActivity={addOptimisticActivity}
        onActivityLogged={(a) => {
          onActivityLogged(a);
          onOpenChange(false);
        }}
      />
    </BottomSheet>
  );
}
