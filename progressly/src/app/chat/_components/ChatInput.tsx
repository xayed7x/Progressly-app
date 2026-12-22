'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { ArrowUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import TextareaAutosize from 'react-textarea-autosize';

const formSchema = z.object({
  message: z.string().min(1, { message: 'Message cannot be empty.' }),
});

interface ChatInputProps {
  onSubmit: (values: { message: string }) => void;
  disabled?: boolean;
}

export function ChatInput({ onSubmit, disabled }: ChatInputProps) {
  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: { message: '' },
  });

  const messageValue = form.watch('message');
  const canSend = !!messageValue?.trim() && !disabled;

  function handleSubmit(values: z.infer<typeof formSchema>) {
    if (disabled) return;
    onSubmit(values);
    form.reset();
  }

  return (
    <form onSubmit={form.handleSubmit(handleSubmit)} className="w-full">
      <div className="flex items-end gap-2 rounded-3xl bg-raised p-1.5 pl-4 shadow-[inset_0_0_0_1px_var(--line)] focus-within:ring-2 focus-within:ring-accent">
        <label htmlFor="coach-message" className="sr-only">
          Message your coach
        </label>
        <TextareaAutosize
          id="coach-message"
          {...form.register('message')}
          maxRows={5}
          placeholder="Ask your coach…"
          enterKeyHint="send"
          className="min-h-[44px] w-full resize-none bg-transparent py-2.5 text-base text-ink outline-none placeholder:text-ink-muted/70"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              form.handleSubmit(handleSubmit)();
            }
          }}
        />
        <button
          type="submit"
          disabled={!canSend}
          aria-label="Send message"
          className={cn(
            'flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-raised',
            canSend ? 'bg-accent-strong text-accent-foreground hover:bg-accent-strong/90' : 'bg-wash/5 text-ink-muted'
          )}
        >
          <ArrowUp className="h-5 w-5" />
        </button>
      </div>
    </form>
  );
}
