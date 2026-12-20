'use client';

import { MotionConfig } from "framer-motion";
import { Toaster } from "@/components/ui/toaster";
import { PwaUpdater } from "@/components/PwaUpdater";
import BottomNav from "./_components/BottomNav";
import DesktopSidebar from "./_components/DesktopSidebar";
import PwaInstallButton from "./_components/PwaInstallButton";

import { usePathname } from "next/navigation";

// Screens that render the app chrome (sidebar on desktop, tab bar on mobile).
const APP_ROUTES = ["/dashboard", "/analytics", "/chat", "/settings"];

export default function Providers({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const showChrome = APP_ROUTES.some((r) => pathname === r || pathname.startsWith(r + "/"));

  return (
    // reducedMotion="user": every Framer Motion animation honours prefers-reduced-motion.
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-dvh flex-col bg-canvas font-sans text-ink">
        {showChrome && <DesktopSidebar />}

        {/* Content. Left margin for the desktop sidebar; bottom padding clears the tab bar. */}
        <main className={`flex-1 ${showChrome ? "pb-[calc(5rem+env(safe-area-inset-bottom))] md:ml-64 md:pb-0" : ""}`}>
          {children}
        </main>

        {showChrome && <BottomNav />}
      </div>
      <PwaInstallButton />
      <PwaUpdater />
      <Toaster />
    </MotionConfig>
  );
}
