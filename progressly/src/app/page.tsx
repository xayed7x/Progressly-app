"use client";

import { useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase-client";
import AuthCard from "./_components/AuthCard";

export default function HomePage() {
  const router = useRouter();
  const supabase = getSupabaseBrowserClient();

  // Signed-in users go straight to their dashboard (the middleware does this too).
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) router.replace("/dashboard");
    });
  }, [router, supabase]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-8 pt-safe">
      <div className="flex items-center gap-2.5 pt-8">
        <Image src="/images/logo.png" alt="" width={36} height={36} className="rounded-xl" priority />
        <span className="text-lg font-extrabold tracking-tight text-ink">Progressly</span>
      </div>

      <div className="flex flex-1 flex-col justify-center py-10">
        <h1 className="text-[40px] font-extrabold leading-[1.08] tracking-tight text-ink">
          A 100-day study sprint with an AI coach.
        </h1>
        <p className="mt-4 max-w-sm text-base leading-relaxed text-ink-muted">
          Time every study session, fill one square a day, and ask a coach that knows your week what to do next.
        </p>

        {/* A glimpse of the 100-day grid: the thing you are here to fill. */}
        <div className="mt-8 grid grid-cols-10 gap-1.5" aria-hidden="true">
          {Array.from({ length: 30 }, (_, i) => (
            <span
              key={i}
              className={
                "aspect-square rounded-[5px] " +
                ([0, 1, 2, 4, 5, 6, 8, 9, 10, 11, 13, 14, 15, 16].includes(i)
                  ? "bg-accent"
                  : [3, 7, 12].includes(i)
                    ? "bg-accent/35"
                    : i === 17
                      ? "bg-accent/10 ring-2 ring-inset ring-accent"
                      : "bg-white/[0.06]")
              }
            />
          ))}
        </div>

        <div className="mt-10">
          <AuthCard />
        </div>
      </div>

      <footer className="flex justify-center gap-6 text-sm text-ink-muted">
        <Link href="/features" className="inline-flex min-h-[44px] items-center hover:text-ink">Features</Link>
        <Link href="/contact" className="inline-flex min-h-[44px] items-center hover:text-ink">Contact</Link>
      </footer>
    </main>
  );
}
