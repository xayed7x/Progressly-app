'use client';

import { Download } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useInstallPrompt } from '@/hooks/useInstallPrompt';
import { IOS_INSTALL_HINT } from '../_components/InstallBanner';
import { Group } from './ui';

/** Settings > Install app. Hidden when the app is already installed or cannot be. */
export function InstallSettings() {
  const installer = useInstallPrompt();
  const { toast } = useToast();
  if (!installer.canInstall) return null;
  return (
    <section aria-label="Install app">
      <Group>
        <button
          onClick={async () => {
            const shown = await installer.install();
            if (!shown) toast({ title: 'Install Progressly', description: IOS_INSTALL_HINT });
          }}
          className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] font-semibold text-ink hover:bg-wash/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
        >
          <Download className="h-4 w-4 text-accent-text" aria-hidden="true" />
          Install app
        </button>
      </Group>
    </section>
  );
}
