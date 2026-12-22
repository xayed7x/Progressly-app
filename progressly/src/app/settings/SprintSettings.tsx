'use client';

import { useState } from 'react';
import { Check, ChevronRight, Edit2, Trophy, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { useDashboard } from '@/hooks/useDashboard';
import { abandonChallenge, updateChallenge } from './actions';
import { Group, GroupTitle } from './ui';

/** Settings > Sprint: rename, start a new one, end it. */
export function SprintSettings({ onStartNew }: { onStartNew: () => void }) {
  const { data, mutate } = useDashboard();
  const { toast } = useToast();
  const challenge = data?.challenge ?? null;
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [confirmEnd, setConfirmEnd] = useState(false);

  if (!data) return null;

  const saveName = async () => {
    if (!challenge || !name.trim()) return;
    const result = await updateChallenge(challenge.id, { name: name.trim() });
    if (result.success) {
      setEditing(false);
      await mutate();
      toast({ title: 'Sprint renamed' });
    } else {
      toast({ title: 'Could not rename', description: result.error, variant: 'destructive' });
    }
  };

  const endSprint = async () => {
    if (!challenge) return;
    const result = await abandonChallenge(challenge.id);
    setConfirmEnd(false);
    if (result.success) {
      await mutate();
      toast({ title: 'Sprint ended' });
    } else {
      toast({ title: 'Could not end the sprint', description: result.error, variant: 'destructive' });
    }
  };

  return (
    <section aria-labelledby="sprint-h">
      <GroupTitle id="sprint-h">Sprint</GroupTitle>
      {challenge ? (
        <Group>
          <div className="p-4">
            <p className="text-sm text-ink-muted">
              {challenge.state === 'completed'
                ? `Complete: all ${challenge.duration_days} days`
                : `Day ${challenge.progress.dayNumber} of ${challenge.duration_days}`}
            </p>
            {editing ? (
              <div className="mt-2 flex gap-2">
                <Input aria-label="Sprint name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
                <Button size="icon" onClick={saveName} aria-label="Save name">
                  <Check />
                </Button>
                <Button size="icon" variant="secondary" onClick={() => setEditing(false)} aria-label="Cancel">
                  <X />
                </Button>
              </div>
            ) : (
              <div className="mt-1 flex items-center justify-between gap-2">
                <p className="truncate text-lg font-bold text-ink">{challenge.name}</p>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Rename sprint"
                  onClick={() => {
                    setName(challenge.name);
                    setEditing(true);
                  }}
                >
                  <Edit2 />
                </Button>
              </div>
            )}
          </div>
          <button
            onClick={onStartNew}
            className="flex min-h-[52px] w-full items-center justify-between px-4 text-left text-[15px] font-medium text-ink hover:bg-wash/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
          >
            Start a new sprint
            <ChevronRight className="h-4 w-4 text-ink-muted" aria-hidden="true" />
          </button>
          {challenge.state !== 'completed' && (
            <button
              onClick={() => setConfirmEnd(true)}
              className="flex min-h-[52px] w-full items-center px-4 text-left text-[15px] font-medium text-warning hover:bg-wash/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
            >
              End this sprint
            </button>
          )}
        </Group>
      ) : (
        <Group>
          <div className="flex flex-col items-start gap-3 p-4">
            <p className="text-[15px] text-ink-muted">No sprint running. Pick a daily study target and fill 100 squares.</p>
            <Button onClick={onStartNew}>
              <Trophy aria-hidden="true" />
              Start a 100-day sprint
            </Button>
          </div>
        </Group>
      )}

      <AlertDialog open={confirmEnd} onOpenChange={setConfirmEnd}>
        <AlertDialogContent className="border-0 bg-raised text-ink">
          <AlertDialogHeader>
            <AlertDialogTitle>End this sprint?</AlertDialogTitle>
            <AlertDialogDescription className="text-ink-muted">
              Your progress is kept, but the sprint is marked as ended. You can&apos;t undo this.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep going</AlertDialogCancel>
            <AlertDialogAction onClick={endSprint}>End sprint</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
