/**
 * EndOfDaySummary Component
 * Modal for reviewing and completing the day
 */

'use client';

import { useState, useMemo } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent } from '@/components/ui/card';
import { 
  Check, 
  Clock, 
  AlertTriangle,
  Smile,
  Meh,
  Frown,
  Zap,
  Battery,
  BatteryLow,
  BatteryMedium,
  BatteryFull
} from 'lucide-react';
import type { 
  Challenge, 
  ActivityReadWithCategory, 
  MoodType, 
  CommitmentProgress 
} from '@/lib/types';
import { apiFetch } from '@/lib/fetcher';
import { challengeDayNumber, computeDayProgress } from '@/lib/challenge';
import { durationMinutes } from '@/lib/time';

interface EndOfDaySummaryProps {
  isOpen: boolean;
  onClose: () => void;
  challenge: Challenge;
  /** The day being reviewed (YYYY-MM-DD) - the day the user is viewing, in their timezone. */
  date: string;
  activities: ActivityReadWithCategory[];
  commitmentProgress: Record<string, CommitmentProgress>;
  onComplete: () => void;
}

interface TimeGap {
  id: string;
  start: string;
  end: string;
  duration_minutes: number;
  filled: boolean;
  category?: string;
}

const MOODS: { value: MoodType; label: string; icon: React.ReactNode }[] = [
  { value: 'great', label: 'Great', icon: <Smile className="w-6 h-6 text-success" /> },
  { value: 'good', label: 'Good', icon: <Smile className="w-6 h-6 text-success" /> },
  { value: 'okay', label: 'Okay', icon: <Meh className="w-6 h-6 text-accent-text" /> },
  { value: 'bad', label: 'Bad', icon: <Frown className="w-6 h-6 text-warning" /> },
  { value: 'terrible', label: 'Terrible', icon: <Frown className="w-6 h-6 text-warning" /> },
];

const QUICK_FILL_OPTIONS = ['Personal', 'Break', 'Eating', 'Family', 'Leisure', 'Other'];

export function EndOfDaySummary({
  isOpen,
  onClose,
  challenge,
  date,
  activities,
  commitmentProgress,
  onComplete
}: EndOfDaySummaryProps) {
  const [mood, setMood] = useState<MoodType | null>(null);
  const [energyLevel, setEnergyLevel] = useState(3);
  const [notes, setNotes] = useState('');
  const [timeGaps, setTimeGaps] = useState<TimeGap[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Shared helper: capped at duration_days, never "day 104 of 100".
  const dayNumber = challengeDayNumber(challenge, date);

  // Same function the server uses for daily_challenge_metrics.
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
        date
      ),
    [challenge.commitments, activities, date]
  );

  // Detect time gaps - only BETWEEN logged activities, not to end of day
  useMemo(() => {
    if (activities.length < 2) {
      setTimeGaps([]);
      return;
    }
    
    // Sort activities by start time
    const sorted = [...activities].sort((a, b) => 
      a.start_time.localeCompare(b.start_time)
    );
    
    const gaps: TimeGap[] = [];
    
    // Only check gaps BETWEEN consecutive activities
    for (let i = 0; i < sorted.length - 1; i++) {
      const currentEnd = sorted[i].end_time;
      const nextStart = sorted[i + 1].start_time;
      
      if (nextStart > currentEnd) {
        // Calculate gap duration
        const [h1, m1] = currentEnd.split(':').map(Number);
        const [h2, m2] = nextStart.split(':').map(Number);
        const gapMinutes = (h2 * 60 + m2) - (h1 * 60 + m1);
        
        // Only report gaps > 30 minutes
        if (gapMinutes > 30) {
          gaps.push({
            id: `gap-${i}`,
            start: currentEnd,
            end: nextStart,
            duration_minutes: gapMinutes,
            filled: false
          });
        }
      }
    }
    
    setTimeGaps(gaps);
  }, [activities]);

  const totalLogged = useMemo(() => {
    return activities.reduce((sum, a) => sum + durationMinutes(a.start_time, a.end_time), 0);
  }, [activities]);

  const handleQuickFill = (gapId: string, category: string) => {
    setTimeGaps(prev => prev.map(g => 
      g.id === gapId ? { ...g, filled: true, category } : g
    ));
  };

  const handleSubmit = async () => {
    setIsSubmitting(true);
    setSubmitError(null);
    try {

      // TODO: Create activities for filled gaps
      for (const gap of timeGaps.filter(g => g.filled && g.category)) {
        console.log('Would create activity for gap:', gap);
      }

      // The server stores mood/energy/notes and recomputes the day's metrics itself.
      await apiFetch(`/api/challenges/${challenge.id}/review`, {
        method: 'POST',
        body: JSON.stringify({
          date,
          mood: mood ?? null,
          energy_level: energyLevel,
          notes: notes || null,
        }),
      });

      onComplete();
      onClose();
    } catch (error) {
      console.error('Error completing day:', error);
      setSubmitError('Could not save your review. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatDuration = (minutes: number) => {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m`;
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-xl font-extrabold">
            Day review — Day {dayNumber}/{challenge.duration_days}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-6 py-4">
          {/* Today's Summary */}
          <div>
            <h3 className="mb-3 flex items-center gap-2 font-bold text-ink">
              <Clock className="w-4 h-4" />
              Today's sessions ({formatDuration(totalLogged)} logged)
            </h3>
            <div className="space-y-2 max-h-40 overflow-y-auto">
              {activities.length === 0 ? (
                <p className="py-4 text-center text-sm text-ink-muted">
                  No activities logged today
                </p>
              ) : (
                activities.map((activity, idx) => (
                  <div key={idx} className="flex items-center gap-3 text-sm">
                    <Check className="w-4 h-4 text-success" />
                    <span className="font-medium">{activity.activity_name}</span>
                    <span className="text-ink-muted">
                      {activity.start_time.slice(0, 5)} - {activity.end_time.slice(0, 5)}
                    </span>
                    <span className="rounded-md bg-raised px-2 py-0.5 text-xs text-ink-muted">
                      {activity.category?.name || 'Uncategorized'}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Missing Time Gaps */}
          {timeGaps.filter(g => !g.filled).length > 0 && (
            <div>
              <h3 className="mb-3 flex items-center gap-2 font-bold text-warning">
                <AlertTriangle className="w-4 h-4" />
                Missing Time ({timeGaps.filter(g => !g.filled).length} gaps)
              </h3>
              <div className="space-y-3">
                {timeGaps.filter(g => !g.filled).map((gap) => (
                  <Card key={gap.id} className="border-0 bg-surface shadow-[inset_0_0_0_1px_var(--line)]">
                    <CardContent className="py-3">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm">
                          {gap.start.slice(0, 5)} - {gap.end.slice(0, 5)} ({formatDuration(gap.duration_minutes)})
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {QUICK_FILL_OPTIONS.map(category => (
                          <Button
                            key={category}
                            variant="secondary"
                            size="sm"
                            className="h-9 text-xs"
                            onClick={() => handleQuickFill(gap.id, category)}
                          >
                            {category}
                          </Button>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {/* Commitment Status */}
          <div>
            <h3 className="mb-3 font-bold text-ink">Today's Goal Status</h3>
            <div className="space-y-2">
              {challenge.commitments.map((commitment) => {
                const status = dayProgress.statuses[commitment.id];
                if (!status || status.status === 'not_applicable') return null;
                const isComplete = status.status === 'complete';
                const actual = typeof status.actual === 'number' ? status.actual : status.actual === 'yes' ? 1 : 0;

                return (
                  <div key={commitment.id} className="flex items-center justify-between text-sm">
                    <span>{commitment.habit}</span>
                    <span className={`flex items-center gap-1 ${isComplete ? 'text-success' : 'text-warning'}`}>
                      {commitment.target === 'complete'
                        ? (isComplete ? '✓ Complete' : '○ Not done')
                        : `${actual}/${commitment.target} ${commitment.unit ?? 'hours'}`}
                      {isComplete ? <Check className="w-4 h-4" /> : null}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Mood Selector */}
          <div>
            <h3 className="mb-3 font-bold text-ink">How was today?</h3>
            <div className="flex gap-2">
              {MOODS.map((m) => (
                <button
                  key={m.value}
                  onClick={() => setMood(m.value)}
                  className={`
                    flex min-h-[64px] flex-1 flex-col items-center justify-center rounded-xl border-2 p-2 transition-colors
                    ${mood === m.value 
                      ? 'border-accent bg-accent/10' 
                      : 'border-transparent bg-surface hover:bg-raised'
                    }
                  `}
                >
                  {m.icon}
                  <span className="text-xs mt-1">{m.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Energy Level */}
          <div>
            <h3 className="mb-3 font-bold text-ink">Energy Level: {energyLevel}/5</h3>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((level) => (
                <button
                  key={level}
                  onClick={() => setEnergyLevel(level)}
                  className={`
                    h-10 flex-1 rounded-lg transition-colors
                    ${energyLevel >= level 
                      ? 'bg-accent' 
                      : 'bg-surface hover:bg-raised'
                    }
                  `}
                />
              ))}
            </div>
          </div>

          {/* Notes */}
          <div>
            <h3 className="mb-2 font-bold text-ink">Notes (optional)</h3>
            <Textarea
              placeholder="Any reflections on today..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="h-24 bg-surface"
            />
          </div>
        </div>

        {submitError && (
          <p role="alert" className="rounded-xl bg-warning/10 px-4 py-3 text-sm text-warning">
            {submitError}
          </p>
        )}

        {/* Actions */}
        <div className="flex gap-3 border-t pt-4">
          <Button variant="secondary" onClick={onClose} className="flex-1">
            Continue Later
          </Button>
          <Button 
            onClick={handleSubmit} 
            disabled={isSubmitting} 
            className="flex-1"
          >
            {isSubmitting ? 'Saving...' : 'Save & Complete Day'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
