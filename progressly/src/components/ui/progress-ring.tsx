"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { clampPct } from "@/lib/format";
import { cn } from "@/lib/utils";

interface ProgressRingProps {
  /** 0-100. Values above 100 are clamped for display. */
  value: number;
  size?: number;
  stroke?: number;
  /** Colour class for the arc (default: the accent). */
  arcClassName?: string;
  className?: string;
  children?: React.ReactNode;
  label?: string;
}

/** One ring, animated fill (honours prefers-reduced-motion via MotionConfig). */
export function ProgressRing({
  value,
  size = 96,
  stroke = 8,
  arcClassName = "stroke-accent",
  className,
  children,
  label,
}: ProgressRingProps) {
  const pct = clampPct(value);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div
      className={cn("relative shrink-0", className)}
      style={{ width: size, height: size }}
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-white/[0.07]" />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          className={arcClassName}
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - pct / 100) }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center text-center">{children}</div>
    </div>
  );
}
