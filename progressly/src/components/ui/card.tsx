import * as React from "react";
import { cn } from "@/lib/utils";

// Soft layered surfaces instead of hard borders: depth comes from tone
// (canvas < surface < raised) and a hairline inset ring.
const cardVariants = {
  default: "bg-surface shadow-[inset_0_0_0_1px_var(--line)]",
  elevated: "bg-raised shadow-md shadow-black/20 ring-1 ring-inset ring-white/[0.06]",
  flat: "bg-surface",
  /** Kept for old call sites; gradients are no longer part of the language. */
  gradient: "bg-raised shadow-[inset_0_0_0_1px_var(--line)]",
} as const;

const paddingVariants = {
  sm: "p-3",
  md: "p-4",
  lg: "p-5",
  xl: "p-6",
} as const;

type CardVariant = keyof typeof cardVariants;
type GradientVariant = "mint" | "purple" | "warm" | "cool" | "pink" | "blue" | "red";
type PaddingVariant = keyof typeof paddingVariants;

interface EnhancedCardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  /** Ignored (kept for API compatibility). */
  gradient?: GradientVariant;
  padding?: PaddingVariant;
  hoverable?: boolean;
}

const Card = React.forwardRef<HTMLDivElement, EnhancedCardProps>(
  ({ className, variant = "default", gradient: _gradient, padding, hoverable = false, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "rounded-2xl text-ink transition-colors duration-200",
        cardVariants[variant],
        padding && paddingVariants[padding],
        hoverable && "cursor-pointer hover:bg-raised",
        className
      )}
      {...props}
    />
  )
);
Card.displayName = "Card";

const CardHeader = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn("flex flex-col space-y-1.5 p-4", className)} {...props} />
  )
);
CardHeader.displayName = "CardHeader";

const CardTitle = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn("text-lg font-semibold leading-tight tracking-tight", className)}
      {...props}
    />
  )
);
CardTitle.displayName = "CardTitle";

const CardDescription = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn("text-sm text-ink-muted", className)} {...props} />
  )
);
CardDescription.displayName = "CardDescription";

const CardContent = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => <div ref={ref} className={cn("p-4 pt-0", className)} {...props} />
);
CardContent.displayName = "CardContent";

const CardFooter = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn("flex items-center p-4 pt-0", className)} {...props} />
  )
);
CardFooter.displayName = "CardFooter";

export { Card, CardHeader, CardFooter, CardTitle, CardDescription, CardContent };
export type { EnhancedCardProps, CardVariant, GradientVariant, PaddingVariant };
