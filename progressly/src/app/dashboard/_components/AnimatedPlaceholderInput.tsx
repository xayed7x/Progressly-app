"use client";

import { Input } from "@/components/ui/input";
import React from "react";

interface AnimatedPlaceholderInputProps {
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  name?: string;
}

/** Plain input with a calm static example (the old typing animation was pure decoration). */
const AnimatedPlaceholderInput = React.forwardRef<HTMLInputElement, AnimatedPlaceholderInputProps>(
  ({ value, onChange, name }, ref) => (
    <Input
      id="activity-name"
      name={name}
      value={value}
      onChange={onChange}
      placeholder="e.g. Physics, chapter 4 problems"
      autoComplete="off"
      required
      ref={ref}
    />
  )
);
AnimatedPlaceholderInput.displayName = "AnimatedPlaceholderInput";

export default AnimatedPlaceholderInput;
