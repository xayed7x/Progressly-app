'use client';

import { useEffect } from 'react';
import Image from 'next/image';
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
    </main>
  );
}
