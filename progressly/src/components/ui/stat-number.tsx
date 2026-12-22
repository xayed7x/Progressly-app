import * as React from "react";
import { cn } from "@/lib/utils";

interface StatNumberProps {
  value: React.ReactNode;
  /** Small unit after the number: "h", "min", "%". */
  unit?: string;
  label?: string;
  size?: "md" | "lg" | "xl";
  /** Highlight with the accent (use sparingly: today's progress, the current day). */
  accent?: boolean;
  className?: string;
}

const sizes = {
  md: "text-2xl",
  lg: "text-4xl",
  xl: "text-6xl",
} as const;

/** Large, confident number with tabular figures so a ticking timer never jitters. */
export function StatNumber({ value, unit, label, size = "lg", accent, className }: StatNumberProps) {
  return (
    <div className={cn("flex flex-col", className)}>
      <div className="flex items-baseline gap-1">
        <span
          className={cn(
            "tnum font-extrabold leading-none tracking-tight",
            sizes[size],
            accent ? "text-accent-text" : "text-ink"
          )}
        >
          {value}
        </span>
        {unit && <span className="text-sm font-semibold text-ink-muted">{unit}</span>}
      </div>
      {label && <span className="mt-1 text-xs text-ink-muted">{label}</span>}
    </div>
  );
}
