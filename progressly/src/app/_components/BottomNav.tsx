"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Sparkles, Settings, BarChart3 } from "lucide-react";
import { COACH_ENABLED } from "@/lib/features";
import { motion } from "framer-motion";

const allLinks = [
  { href: "/dashboard", label: "Home", icon: Home },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/chat", label: "Coach", icon: Sparkles },
  { href: "/settings", label: "Settings", icon: Settings },
];

// The coach is hidden unless NEXT_PUBLIC_COACH_ENABLED=true.
const navLinks = allLinks.filter((l) => COACH_ENABLED || l.href !== "/chat");

export default function BottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-50 bg-surface/95 pb-safe shadow-[0_-1px_0_var(--line)] md:hidden"
    >
      <ul className="mx-auto flex h-16 max-w-md items-stretch justify-around px-2">
        {navLinks.map((link) => {
          const isActive = pathname === link.href || pathname.startsWith(link.href + "/");
          return (
            <li key={link.href} className="flex-1">
              <Link
                href={link.href}
                aria-current={isActive ? "page" : undefined}
                className="relative flex h-full min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-semibold transition-colors"
              >
                {isActive && (
                  <motion.span
                    layoutId="bottom-nav-pill"
                    className="absolute inset-x-3 top-1.5 h-8 rounded-full bg-accent/15"
                    transition={{ type: "spring", stiffness: 500, damping: 40 }}
                  />
                )}
                <link.icon
                  className={`relative h-5 w-5 ${isActive ? "text-accent" : "text-ink-muted"}`}
                  strokeWidth={isActive ? 2.4 : 1.9}
                />
                <span className={`relative ${isActive ? "text-ink" : "text-ink-muted"}`}>{link.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
