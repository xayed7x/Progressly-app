"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { getSupabaseBrowserClient } from "@/lib/supabase-client";

export default function VerifyAuthPage() {
  const router = useRouter();
  const [status, setStatus] = useState("Verifying session...");

  useEffect(() => {
    const verify = async () => {
      const supabase = getSupabaseBrowserClient();
      
      // 1. Ensure we have a session on the client
      const { data: { session } } = await supabase.auth.getSession();
      
      if (!session) {
        // If no session, something went wrong with the callback
        console.error("No session found in verify page");
        router.replace("/?error=no_session");
        return;
      }

      router.replace("/dashboard");
    };

    verify();
  }, [router]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-4 px-5" aria-busy="true">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-24 w-full rounded-3xl" />
      <p role="status" className="text-sm text-ink-muted">{status}</p>
    </main>
  );
}
