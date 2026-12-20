"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Pencil, CloudOff, Trash2 } from "lucide-react";
import type { ActivityReadWithCategory } from "@/lib/types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogClose,
} from "@/components/ui/dialog";
import { EditActivityDialog } from "./EditActivityDialog";
import { deleteActivity } from "@/app/dashboard/activity-actions";
import { defaultCategoryHexColors } from "@/lib/constants";
import { durationMinutes } from "@/lib/time";
import { formatClockTime, formatMinutes } from "@/lib/format";

/**
 * One row of the timeline: start time | subject dot on the rail | name + duration.
 * Edit and delete keep their existing behaviour.
 */
export default function ActivityCard({
  activity,
  onActivityUpdated,
  isPendingSync = false,
  index = 0,
  isLast = false,
}: {
  activity: ActivityReadWithCategory;
  onActivityUpdated: () => void;
  isPendingSync?: boolean;
  index?: number;
  isLast?: boolean;
}) {
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const color =
    (activity.category?.name && defaultCategoryHexColors[activity.category.name]) ||
    activity.category?.color ||
    "#808080";
  let minutes = 0;
  try {
    minutes = durationMinutes(activity.start_time, activity.end_time);
  } catch {
    /* malformed time: show no duration */
  }

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await deleteActivity(Number(activity.id));
      onActivityUpdated();
    } catch (error) {
      console.error("Failed to delete activity", error);
    } finally {
      setIsDeleteOpen(false);
      setIsDeleting(false);
    }
  };

  return (
    <>
      <motion.li
        layout="position"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, delay: Math.min(index, 6) * 0.03 }}
        className="grid grid-cols-[60px_16px_minmax(0,1fr)] gap-x-3"
      >
        <div className="tnum pt-3 text-right text-xs font-semibold leading-5 text-ink-muted">
          {formatClockTime(activity.start_time)}
        </div>

        {/* Rail */}
        <div className="relative flex justify-center" aria-hidden="true">
          {!isLast && <span className="absolute bottom-[-4px] top-6 w-px bg-white/10" />}
          <span className="relative z-10 mt-[18px] h-3 w-3 rounded-full ring-4 ring-canvas" style={{ backgroundColor: color }} />
        </div>

        <div className="flex min-h-[56px] items-center justify-between gap-2 pb-3">
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold text-ink">{activity.activity_name}</p>
            <p className="tnum flex items-center gap-1.5 text-sm text-ink-muted">
              {minutes > 0 ? formatMinutes(minutes) : "—"}
              {activity.category?.name && activity.category.name !== activity.activity_name && (
                <span className="truncate">· {activity.category.name}</span>
              )}
              {isPendingSync && (
                <span title="Waiting to sync" className="inline-flex items-center gap-1 text-warning">
                  <CloudOff className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="sr-only">Waiting to sync</span>
                </span>
              )}
            </p>
          </div>
          <div className="flex shrink-0 items-center">
            <Button
              size="icon"
              variant="ghost"
              className="h-11 w-11"
              onClick={() => setIsEditOpen(true)}
              disabled={isDeleting}
              aria-label={`Edit ${activity.activity_name}`}
            >
              <Pencil />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-11 w-11 hover:text-warning"
              onClick={() => setIsDeleteOpen(true)}
              disabled={isDeleting}
              aria-label={`Delete ${activity.activity_name}`}
            >
              <Trash2 />
            </Button>
          </div>
        </div>
      </motion.li>

      <EditActivityDialog
        activity={activity}
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        onActivityUpdated={onActivityUpdated}
      />

      <Dialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Delete this session?</DialogTitle>
            <DialogDescription>
              <span className="font-semibold text-ink">{activity.activity_name}</span> will be removed from your day.
              This can&apos;t be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <DialogClose asChild>
              <Button variant="outline">Keep it</Button>
            </DialogClose>
            <Button variant="destructive" onClick={handleDelete} disabled={isDeleting}>
              {isDeleting ? "Deleting…" : "Delete session"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
