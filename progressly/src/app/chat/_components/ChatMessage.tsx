'use client';

import { Message } from '@/lib/types';
import { cn } from '@/lib/utils';
import ReactMarkdown from 'react-markdown';
import { motion } from 'framer-motion';

interface ChatMessageProps {
  message: Message;
  isStreaming?: boolean;
}

export function ChatMessage({ message, isStreaming = false }: ChatMessageProps) {
  const isUser = message.role === 'user';

  return (
    <motion.div
      className={cn('flex w-full', isUser ? 'justify-end' : 'justify-start')}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
    >
      <div
        className={cn(
          'max-w-[88%] px-4 py-3 text-[15px] leading-relaxed sm:max-w-[80%]',
          isUser
            ? 'rounded-2xl rounded-br-md bg-raised text-ink shadow-[inset_-3px_0_0_0_rgb(var(--accent))]'
            : 'rounded-2xl rounded-bl-md bg-surface text-ink shadow-[inset_0_0_0_1px_var(--line)]',
          message.status === 'pending' && 'opacity-60'
        )}
      >
        {isUser ? (
          <p className="whitespace-pre-wrap break-words">{message.content}</p>
        ) : (
          <div className="break-words">
            <ReactMarkdown
              components={{
                h1: ({ children }) => <h1 className="mb-2 mt-4 text-lg font-bold first:mt-0">{children}</h1>,
                h2: ({ children }) => <h2 className="mb-2 mt-4 text-base font-bold first:mt-0">{children}</h2>,
                h3: ({ children }) => <h3 className="mb-1.5 mt-3 text-base font-semibold first:mt-0">{children}</h3>,
                p: ({ children }) => <p className="mb-3 last:mb-0">{children}</p>,
                ul: ({ children }) => <ul className="mb-3 ml-5 list-disc space-y-1.5 marker:text-ink-muted last:mb-0">{children}</ul>,
                ol: ({ children }) => <ol className="mb-3 ml-5 list-decimal space-y-1.5 marker:text-ink-muted last:mb-0">{children}</ol>,
                li: ({ children }) => <li className="pl-0.5">{children}</li>,
                strong: ({ children }) => <strong className="font-bold text-ink">{children}</strong>,
                em: ({ children }) => <em className="italic">{children}</em>,
                code: ({ className, children, ...props }) =>
                  !className ? (
                    <code className="rounded-md bg-raised px-1.5 py-0.5 font-mono text-[13px] text-accent-text" {...props}>
                      {children}
                    </code>
                  ) : (
                    <code className="block overflow-x-auto rounded-xl bg-canvas p-3 font-mono text-[13px]" {...props}>
                      {children}
                    </code>
                  ),
                pre: ({ children }) => <pre className="mb-3 max-w-full overflow-x-auto last:mb-0">{children}</pre>,
                blockquote: ({ children }) => (
                  <blockquote className="my-3 border-l-2 border-accent/60 pl-3 text-ink-muted">{children}</blockquote>
                ),
                hr: () => <hr className="my-4 border-line" />,
                a: ({ href, children }) => (
                  <a href={href} className="font-medium text-accent-text underline underline-offset-2" target="_blank" rel="noopener noreferrer">
                    {children}
                  </a>
                ),
              }}
            >
              {message.content}
            </ReactMarkdown>
            {isStreaming && (
              <span className="ml-0.5 inline-block h-4 w-[3px] translate-y-0.5 animate-pulse bg-accent" aria-hidden="true" />
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
}
