"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Sparkles, Settings, BarChart3 } from "lucide-react";
import { COACH_ENABLED } from "@/lib/features";
import { useUser } from "@/components/AuthProvider";
import Image from "next/image";

const allLinks = [
  { href: "/dashboard", label: "Home", icon: Home },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/chat", label: "Coach", icon: Sparkles },
  { href: "/settings", label: "Settings", icon: Settings },
];

// The coach is hidden unless NEXT_PUBLIC_COACH_ENABLED=true.
const navLinks = allLinks.filter((l) => COACH_ENABLED || l.href !== "/chat");

export default function DesktopSidebar() {
  const pathname = usePathname();
  const user = useUser();

  const profilePicture = user?.user_metadata?.avatar_url || user?.user_metadata?.picture;
  const displayName = user?.user_metadata?.full_name || user?.email?.split("@")[0] || "You";

  return (
    <aside className="fixed left-0 top-0 z-40 hidden h-dvh w-64 flex-col bg-surface md:flex">
      <div className="px-6 pb-4 pt-7">
        <Link href="/dashboard" className="flex items-center gap-3 rounded-xl">
          <Image src="/images/logo.png" alt="" width={36} height={36} className="rounded-xl" />
          <span className="text-lg font-extrabold tracking-tight text-ink">Progressly</span>
        </Link>
      </div>

      <nav aria-label="Main" className="flex-1 px-3 py-2">
        <ul className="space-y-1">
          {navLinks.map((link) => {
            const isActive = pathname === link.href || pathname.startsWith(link.href + "/");
            return (
              <li key={link.href}>
                <Link
                  href={link.href}
                  aria-current={isActive ? "page" : undefined}
                  className={`flex min-h-[44px] items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors ${
                    isActive ? "bg-raised text-ink" : "text-ink-muted hover:bg-raised/60 hover:text-ink"
                  }`}
                >
                  <link.icon className={`h-5 w-5 ${isActive ? "text-accent-text" : ""}`} />
                  {link.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="p-3">
        <Link
          href="/settings"
          className="flex items-center gap-3 rounded-xl p-3 transition-colors hover:bg-raised/60"
        >
          {profilePicture ? (
            <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-full">
              <Image src={profilePicture} alt="" fill className="object-cover" unoptimized />
            </span>
          ) : (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-raised text-sm font-bold text-accent-text">
              {displayName.charAt(0).toUpperCase()}
            </span>
          )}
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-ink">{displayName}</span>
            <span className="block truncate text-xs text-ink-muted">{user?.email}</span>
          </span>
        </Link>
      </div>
    </aside>
  );
}
