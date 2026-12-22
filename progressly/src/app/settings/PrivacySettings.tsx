'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Download, ShieldCheck, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { apiFetch } from '@/lib/fetcher';
import { getSupabaseBrowserClient } from '@/lib/supabase-client';
import { useToast } from '@/hooks/use-toast';
import { Group, GroupTitle } from './ui';

export const DELETE_WORD = 'DELETE';

/** Settings > Privacy & data: download everything, delete the account (type DELETE), legal links. */
export function PrivacySettings() {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const confirmed = typed === DELETE_WORD;

  const remove = async () => {
    if (!confirmed) return;
    setBusy(true);
    try {
      await apiFetch('/api/account/delete', { method: 'POST', body: JSON.stringify({ confirm: DELETE_WORD }) });
      await getSupabaseBrowserClient().auth.signOut({ scope: 'local' }).catch(() => {});
      try {
        localStorage.clear();
        sessionStorage.clear();
      } catch {
        /* private mode */
      }
      router.replace('/');
      router.refresh();
    } catch (e) {
      toast({ title: 'Could not delete your account', description: e instanceof Error ? e.message : 'Please try again.', variant: 'destructive' });
      setBusy(false);
    }
  };

  const rowClass =
    'flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] font-semibold text-ink hover:bg-wash/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent';

  return (
    <section aria-labelledby="privacy-h">
      <GroupTitle id="privacy-h">Privacy &amp; data</GroupTitle>
      <Group>
        <a href="/api/account/export" download className={rowClass}>
          <Download className="h-4 w-4 text-accent-text" aria-hidden="true" />
          Download my data
          <span className="ml-auto text-sm font-normal text-ink-muted">JSON</span>
        </a>
        <Link href="/privacy" className={rowClass}>
          <ShieldCheck className="h-4 w-4 text-accent-text" aria-hidden="true" />
          Privacy
        </Link>
        <Link href="/terms" className={rowClass}>
          <ShieldCheck className="h-4 w-4 text-accent-text" aria-hidden="true" />
          Terms
        </Link>
        <button type="button" onClick={() => setOpen(true)} className={`${rowClass} text-warning`}>
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Delete my account
        </button>
      </Group>

      <Dialog
        open={open}
        onOpenChange={(o) => {
          if (busy) return;
          setOpen(o);
          if (!o) setTyped('');
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete my account</DialogTitle>
            <DialogDescription>
              This permanently deletes your study sessions, subjects, buddies, notifications, coach messages and your login. It cannot be undone.
              You can download your data first.
            </DialogDescription>
          </DialogHeader>
          <div>
            <label htmlFor="delete-confirm" className="mb-1.5 block text-sm font-semibold text-ink">
              Type {DELETE_WORD} to confirm
            </label>
            <Input
              id="delete-confirm"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
            />
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={remove} disabled={!confirmed || busy}>
              {busy ? 'Deleting…' : 'Delete everything'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
