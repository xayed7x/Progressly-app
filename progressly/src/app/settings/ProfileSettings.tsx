'use client';

import { resolveDisplayName } from '@/lib/buddies';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Edit2, LogOut, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { useDashboard } from '@/hooks/useDashboard';
import { updateStudyProfile } from '@/hooks/useStudy';
import { useUser } from '@/components/AuthProvider';
import { getSupabaseBrowserClient } from '@/lib/supabase-client';
import { Group } from './ui';

/** Settings > Profile: photo, the name your buddies see, log out. */
export function ProfileSettings() {
  const user = useUser();
  const router = useRouter();
  const { data, mutate } = useDashboard();
  const { toast } = useToast();
  const profile = data?.study?.profile ?? null;
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');

  const fallback = user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'You';
  const displayName = resolveDisplayName(profile?.display_name, user?.user_metadata?.full_name) || fallback;
  const avatar = user?.user_metadata?.avatar_url || user?.user_metadata?.picture;
  useEffect(() => setName(displayName), [displayName]);

  const saveName = async () => {
    const next = name.trim();
    if (!next) return;
    try {
      await updateStudyProfile({ display_name: next });
      await mutate();
      setEditing(false);
    } catch (e) {
      toast({ title: 'Could not save', description: e instanceof Error ? e.message : 'Try again.', variant: 'destructive' });
    }
  };

  const logout = async () => {
    await getSupabaseBrowserClient().auth.signOut();
    router.push('/');
    router.refresh();
  };

  return (
    <section aria-label="Profile">
      <Group>
        <div className="flex items-center gap-4 p-4">
          {avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatar} alt="" width={56} height={56} className="h-14 w-14 shrink-0 rounded-full object-cover" referrerPolicy="no-referrer" />
          ) : (
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-raised text-xl font-extrabold text-accent-text">
              {displayName.charAt(0).toUpperCase()}
            </span>
          )}
          <div className="min-w-0 flex-1">
            {editing ? (
              <div className="flex gap-2">
                <Input aria-label="Your name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoFocus />
                <Button size="icon" onClick={saveName} aria-label="Save name">
                  <Check />
                </Button>
                <Button size="icon" variant="secondary" onClick={() => setEditing(false)} aria-label="Cancel">
                  <X />
                </Button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-lg font-bold text-ink">{displayName}</p>
                {profile && (
                  <Button size="icon" variant="ghost" aria-label="Edit name" onClick={() => setEditing(true)}>
                    <Edit2 />
                  </Button>
                )}
              </div>
            )}
            <p className="truncate text-sm text-ink-muted">{user?.email}</p>
          </div>
        </div>
        <button
          onClick={logout}
          className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] font-semibold text-warning hover:bg-wash/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Log out
        </button>
      </Group>
    </section>
  );
}
