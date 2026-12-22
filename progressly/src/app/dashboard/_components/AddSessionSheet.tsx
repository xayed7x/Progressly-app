'use client';

import { BottomSheet } from '@/components/ui/bottom-sheet';
import { SessionForm } from './SessionForm';
import type { ActivityReadWithCategory, Category } from '@/lib/types';

interface AddSessionSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The study day the session belongs to (YYYY-MM-DD). */
  date: string;
  /** The user's study subjects. */
  categories: Category[];
  lastEndTime?: string;
  onActivityLogged: (activity?: ActivityReadWithCategory) => void;
}

export function AddSessionSheet({ open, onOpenChange, date, categories, lastEndTime, onActivityLogged }: AddSessionSheetProps) {
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Add past session" description="Study time you forgot to track.">
      <SessionForm
        subjects={categories}
        date={date}
        lastEndTime={lastEndTime}
        onLogged={(a) => {
          onActivityLogged(a);
          onOpenChange(false);
        }}
      />
    </BottomSheet>
  );
}
