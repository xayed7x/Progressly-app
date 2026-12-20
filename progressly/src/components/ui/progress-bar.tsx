"use client";

import { motion } from "framer-motion";
import { clampPct } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Thin progress bar. Never renders above 100%. */
export function ProgressBar({
  value,
  className,
  barClassName = "bg-accent",
  label,
}: {
  value: number;
  className?: string;
  barClassName?: string;
  label?: string;
}) {
  const pct = clampPct(value);
  return (
    <div
      className={cn("h-2 w-full overflow-hidden rounded-full bg-white/[0.07]", className)}
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <motion.div
        className={cn("h-full rounded-full", barClassName)}
        initial={{ width: 0 }}
        animate={{ width: `${pct}%` }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
      />
    </div>
  );
}
