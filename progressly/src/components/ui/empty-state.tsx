import * as React from "react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  /** The one thing the user can do next. */
  action?: React.ReactNode;
  className?: string;
}

/** A short helpful message and (at most) one action. Never a bare "No data". */
export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center gap-3 px-4 py-8 text-center", className)}>
      {icon && (
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-raised text-accent-text [&_svg]:h-6 [&_svg]:w-6">
          {icon}
        </div>
      )}
      <div className="space-y-1">
        <p className="text-base font-semibold text-ink">{title}</p>
        {description && <p className="mx-auto max-w-xs text-sm text-ink-muted">{description}</p>}
      </div>
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
