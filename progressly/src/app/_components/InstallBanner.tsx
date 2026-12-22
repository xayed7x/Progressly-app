'use client';

import { Download, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { useInstallPrompt } from '@/hooks/useInstallPrompt';

export const IOS_INSTALL_HINT = "Tap the Share button, then 'Add to Home Screen'.";

/** One-time, dismissible banner that sits in the page flow (never floats over content). */
export function InstallBanner() {
  const { showBanner, state, install, dismissBanner } = useInstallPrompt();
  const { toast } = useToast();
  if (!showBanner) return null;

  const onInstall = async () => {
    const shown = await install();
    if (!shown && state === 'ios') toast({ title: 'Install Progressly', description: IOS_INSTALL_HINT });
    dismissBanner();
  };

  return (
    <div
      role="region"
      aria-label="Install the app"
      className="flex items-center gap-3 rounded-2xl bg-surface p-3 pl-4 shadow-[inset_0_0_0_1px_var(--line)]"
    >
      <Download className="h-5 w-5 shrink-0 text-accent-text" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-sm text-ink">
        <span className="font-semibold">Add Progressly to your home screen</span>
        <span className="text-ink-muted"> for one-tap studying.</span>
      </p>
      <Button size="sm" variant="secondary" onClick={onInstall}>
        Install
      </Button>
      <button
        onClick={dismissBanner}
        aria-label="Dismiss"
        className="-mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-wash/5 hover:text-ink"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
