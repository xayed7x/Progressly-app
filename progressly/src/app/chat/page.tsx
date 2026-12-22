'use client';

import { useState, useEffect, useRef } from 'react';
import useSWR from 'swr';
import { ArrowDown, Sparkles } from 'lucide-react';
import { fetcher } from '@/lib/fetcher';
import { ThinkingIndicator } from './_components/ThinkingIndicator';
import { useChatStream } from '@/hooks/useChatStream';
import { ChatInput } from './_components/ChatInput';
import { ChatMessage as UIChatMessage } from './_components/ChatMessage';
import { Skeleton } from '@/components/ui/skeleton';

interface Message {
  id: string;
  role: 'user' | 'ai';
  content: string;
  created_at?: string;
}

interface ChatHistoryResponse {
  id: string;
  created_at: string;
  messages: Message[];
}

const SUGGESTIONS = [
  'How did my study week go?',
  "Plan tomorrow's study blocks",
  "I'm losing motivation. Help me restart.",
];

export default function ChatPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [isUserScrolledUp, setIsUserScrolledUp] = useState(false);

  const chatContainerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const { data, error: swrError, isLoading } = useSWR<ChatHistoryResponse>('/api/chat/history', fetcher);

  const { isStreaming, isAiThinking, error: streamError, sendMessage } = useChatStream({ messages, setMessages });

  useEffect(() => {
    if (isLoading) return;
    setMessages(data && data.messages.length > 0 ? data.messages : []);
  }, [data, isLoading]);

  useEffect(() => {
    if (!isUserScrolledUp) bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isUserScrolledUp, isAiThinking]);

  const handleScroll = () => {
    const el = chatContainerRef.current;
    if (!el) return;
    setIsUserScrolledUp(el.scrollHeight - el.scrollTop - el.clientHeight >= 100);
  };

  const scrollToBottom = () => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    setIsUserScrolledUp(false);
  };

  const displayError = swrError || streamError;
  const busy = isStreaming || isAiThinking;

  return (
    // Height = viewport minus the mobile tab bar, so the input rides above the nav and the keyboard.
    <div className="mx-auto flex h-[calc(100dvh-5rem-env(safe-area-inset-bottom))] w-full max-w-3xl flex-col md:h-dvh">
      <header className="flex shrink-0 items-center gap-3 px-4 pb-3 pt-5 md:pt-8">
        <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-raised text-accent-text">
          <Sparkles className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <h1 className="text-lg font-extrabold leading-tight text-ink">Coach</h1>
          <p className="text-xs text-ink-muted">Knows your sessions and your 100-day plan</p>
        </div>
      </header>

      <div ref={chatContainerRef} onScroll={handleScroll} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4">
        {isLoading ? (
          <div className="space-y-4 py-4" aria-busy="true" aria-label="Loading your conversation">
            <Skeleton className="h-16 w-3/4 rounded-2xl" />
            <Skeleton className="ml-auto h-12 w-2/3 rounded-2xl" />
            <Skeleton className="h-24 w-4/5 rounded-2xl" />
          </div>
        ) : messages.length === 0 && !busy ? (
          <div className="flex h-full flex-col items-center justify-center pb-6 text-center">
            <h2 className="text-2xl font-extrabold tracking-tight text-ink">What do you want to work on?</h2>
            <p className="mt-2 max-w-xs text-sm text-ink-muted">
              Ask about your week, your plan, or how to stay on track. Tap one to start.
            </p>
            <ul className="mt-6 flex w-full max-w-sm flex-col gap-2">
              {SUGGESTIONS.map((s) => (
                <li key={s}>
                  <button
                    onClick={() => sendMessage(s)}
                    className="flex min-h-[52px] w-full items-center rounded-2xl bg-surface px-4 text-left text-[15px] font-medium text-ink shadow-[inset_0_0_0_1px_var(--line)] transition-colors hover:bg-raised"
                  >
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="space-y-4 py-4">
            {messages.map((message, index) => (
              <UIChatMessage
                key={message.id}
                message={message}
                isStreaming={isStreaming && index === messages.length - 1 && message.role === 'ai'}
              />
            ))}
            {isAiThinking && <ThinkingIndicator />}
            {displayError && (
              <div role="alert" className="rounded-2xl bg-warning/10 px-4 py-3 text-sm text-warning">
                {displayError.message}
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        )}

        {isUserScrolledUp && (
          <button
            onClick={scrollToBottom}
            aria-label="Scroll to latest message"
            className="sticky bottom-3 left-1/2 z-10 mx-auto flex h-11 w-11 -translate-x-1/2 items-center justify-center rounded-full bg-raised text-ink shadow-lg ring-1 ring-wash/10"
          >
            <ArrowDown className="h-5 w-5" />
          </button>
        )}
      </div>

      <div className="shrink-0 bg-canvas px-4 pb-3 pt-2 md:pb-6">
        <ChatInput onSubmit={(d) => sendMessage(d.message)} disabled={busy} />
      </div>
    </div>
  );
}
