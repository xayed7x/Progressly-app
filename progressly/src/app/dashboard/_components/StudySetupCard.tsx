'use client';

import { GraduationCap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { needsStudySetup } from '@/lib/study';

interface StudySetupCardProps {
  /** The dashboard payload (only the two study fields are read). */
  data: { study_available: boolean; study: unknown | null } | null | undefined;
  onStart: () => void;
}

/**
 * Shown at the top of Home to people who started before the study profile existed
 * (study tables available, but no profile saved yet). Renders nothing otherwise.
 */
export function StudySetupCard({ data, onStart }: StudySetupCardProps) {
  if (!needsStudySetup(data)) return null;
  return (
    <section
      aria-labelledby="study-setup-h"
      className="rounded-3xl bg-accent/10 p-5 ring-1 ring-inset ring-accent/40"
    >
      <h2 id="study-setup-h" className="flex items-center gap-2 text-lg font-extrabold text-ink">
        <GraduationCap className="h-5 w-5 text-accent-text" aria-hidden="true" />
        Set up your study profile (1 min)
      </h2>
      <p className="mt-1 text-sm text-ink-muted">
        Pick your subjects and daily target to unlock subject timers and study buddies. Your current plan and
        progress stay as they are.
      </p>
      <Button variant="secondary" className="mt-4 w-full" size="lg" onClick={onStart}>
        Set up my profile
      </Button>
    </section>
  );
}
