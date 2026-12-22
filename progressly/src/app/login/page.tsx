'use client';

import { useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useUser } from '@/components/AuthProvider';
import AuthCard from '../_components/AuthCard';

export default function LoginPage() {
  const router = useRouter();
  const user = useUser();

  useEffect(() => {
    if (user) router.replace('/dashboard');
  }, [user, router]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-8 px-5 py-10">
      <div className="flex items-center gap-2.5">
        <Image src="/images/logo.png" alt="" width={36} height={36} className="rounded-xl" priority />
        <span className="text-lg font-extrabold tracking-tight text-ink">Progressly</span>
      </div>
      <AuthCard />
      <p className="mt-6 text-center text-xs text-ink-muted">
        <Link href="/privacy" className="underline-offset-2 hover:underline">Privacy</Link>
        <span aria-hidden="true"> · </span>
        <Link href="/terms" className="underline-offset-2 hover:underline">Terms</Link>
      </p>
    </main>
  );
}
