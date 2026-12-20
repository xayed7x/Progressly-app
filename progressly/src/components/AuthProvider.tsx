'use client';

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { syncBrowserTimezone } from '@/lib/time/browser-timezone';

interface AuthContextValue {
  /** The browser client - for authentication calls only (never table queries). */
  supabase: SupabaseClient;
  user: User | null;
  isLoading: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Replaces the deprecated @/components/AuthProvider SessionContextProvider. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const supabase = useMemo(() => getSupabaseBrowserClient(), []);
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!active) return;
      setUser(data.user ?? null);
      setIsLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setIsLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  // Tell the server which timezone this user lives in (cookie + stored setting).
  useEffect(() => {
    syncBrowserTimezone({ persist: !!user });
  }, [user]);

  const value = useMemo(() => ({ supabase, user, isLoading }), [supabase, user, isLoading]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

function useAuthContext(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useUser/useSupabaseClient must be used inside <AuthProvider>.');
  return ctx;
}

export function useUser(): User | null {
  return useAuthContext().user;
}

export function useAuthLoading(): boolean {
  return useAuthContext().isLoading;
}

/** For sign-in / sign-out only. */
export function useSupabaseClient(): SupabaseClient {
  return useAuthContext().supabase;
}
