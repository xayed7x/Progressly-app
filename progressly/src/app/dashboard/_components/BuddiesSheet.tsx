'use client';

import { BottomSheet } from '@/components/ui/bottom-sheet';
import { BuddiesPanel, type BuddiesPanelProps } from './BuddiesPanel';

interface BuddiesSheetProps extends Omit<BuddiesPanelProps, 'autoInvite'> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function BuddiesSheet({ open, onOpenChange, ...panel }: BuddiesSheetProps) {
  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Study buddies"
      description="Study together. Buddies see your time, not your notes."
    >
      <BuddiesPanel {...panel} autoInvite={open} />
    </BottomSheet>
  );
}
