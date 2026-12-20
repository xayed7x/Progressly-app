'use client';

import { motion } from 'framer-motion';

export function ThinkingIndicator() {
  return (
    <div className="flex items-start" role="status">
      <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-md bg-surface px-4 py-3.5 shadow-[inset_0_0_0_1px_var(--line)]">
        <span className="sr-only">Your coach is thinking</span>
        {[0, 1, 2].map((index) => (
          <motion.span
            key={index}
            aria-hidden="true"
            className="h-2 w-2 rounded-full bg-ink-muted"
            animate={{ opacity: [0.3, 1, 0.3], y: [0, -3, 0] }}
            transition={{ duration: 1.1, repeat: Infinity, delay: index * 0.18, ease: 'easeInOut' }}
          />
        ))}
      </div>
    </div>
  );
}
