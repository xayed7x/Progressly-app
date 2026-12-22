'use client';

import { MotionConfig } from 'framer-motion';

/** framer-motion is only used by the chat route; every animation honours prefers-reduced-motion. */
export function MotionRoot({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
