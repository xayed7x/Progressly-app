import Link from 'next/link';
import Image from 'next/image';

/** Shared frame for /privacy and /terms: plain, readable, works signed out. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-2xl px-5 pb-16 pt-safe">
      <header className="flex items-center justify-between pt-8">
        <Link href="/" className="flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          <Image src="/images/logo.png" alt="" width={32} height={32} className="rounded-xl" />
          <span className="text-lg font-extrabold tracking-tight text-ink">Progressly</span>
        </Link>
        <nav aria-label="Legal" className="flex gap-4 text-sm font-semibold text-ink-muted">
          <Link href="/privacy" className="hover:text-ink">Privacy</Link>
          <Link href="/terms" className="hover:text-ink">Terms</Link>
        </nav>
      </header>
      <article className="mt-10 space-y-4 text-[15px] leading-relaxed text-ink [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-extrabold [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1.5 [&_a]:text-info [&_a]:underline">
        <h1 className="text-[30px] font-extrabold leading-tight tracking-tight">{title}</h1>
        <p className="text-sm text-ink-muted">Last updated: {updated}</p>
        {children}
      </article>
    </main>
  );
}

export function LegalContact({ email }: { email: string | null }) {
  return email ? (
    <p>
      Questions or requests: <a href={`mailto:${email}`}>{email}</a>
    </p>
  ) : (
    <p>You can do the most important things yourself in Settings &gt; Privacy &amp; data (download or delete your data).</p>
  );
}
