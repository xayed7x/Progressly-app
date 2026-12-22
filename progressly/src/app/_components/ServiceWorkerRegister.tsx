'use client';

import { useEffect } from 'react';
import { syncPush } from '@/lib/push/client';

/** Makes /sw-custom.js the active worker (replacing any old one) and repairs a stale push subscription. */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const run = () => {
      syncPush().catch((error) => console.log('SW registration failed: ', error));
    };
    if (document.readyState === 'complete') run();
    else window.addEventListener('load', run, { once: true });
    return () => window.removeEventListener('load', run);
  }, []);
  return null;
}
