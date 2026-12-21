'use client';

import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

declare global {
  interface Window {
    __installPrompt?: BeforeInstallPromptEvent | null;
  }
}

export type InstallState = 'installed' | 'prompt' | 'ios' | 'unavailable';

const DISMISSED_KEY = 'progressly_install_banner_dismissed';

/**
 * One place that knows whether the app can be installed:
 *  - 'prompt'  : the browser offered an install prompt (Android / desktop Chrome)
 *  - 'ios'     : Safari on iOS, where the user has to use Share -> Add to Home Screen
 *  - 'installed' / 'unavailable' : nothing to offer
 */
export function useInstallPrompt() {
  const [state, setState] = useState<InstallState>('unavailable');
  const [bannerDismissed, setBannerDismissed] = useState(true); // hidden until we have read storage

  useEffect(() => {
    try {
      setBannerDismissed(localStorage.getItem(DISMISSED_KEY) === '1');
    } catch {
      setBannerDismissed(false);
    }

    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) {
      setState('installed');
      return;
    }

    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) && !('MSStream' in window);
    if (window.__installPrompt) setState('prompt');
    else if (ios) setState('ios');

    const onPrompt = (e: Event) => {
      e.preventDefault();
      window.__installPrompt = e as BeforeInstallPromptEvent;
      setState('prompt');
    };
    const onInstalled = () => {
      window.__installPrompt = null;
      setState('installed');
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  /** Returns true when the browser prompt was shown (false: caller should show manual steps). */
  const install = useCallback(async (): Promise<boolean> => {
    const evt = window.__installPrompt;
    if (!evt) return false;
    await evt.prompt();
    const { outcome } = await evt.userChoice;
    if (outcome === 'accepted') {
      window.__installPrompt = null;
      setState('installed');
    }
    return true;
  }, []);

  const dismissBanner = useCallback(() => {
    setBannerDismissed(true);
    try {
      localStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      /* private mode: just hide for this visit */
    }
  }, []);

  return {
    state,
    canInstall: state === 'prompt' || state === 'ios',
    showBanner: (state === 'prompt' || state === 'ios') && !bannerDismissed,
    install,
    dismissBanner,
  };
}
