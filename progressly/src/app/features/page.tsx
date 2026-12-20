import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Features - Time Tracking & Productivity Tools",
  description: "Discover Progressly's powerful features: AI-powered time tracking, goal setting, progress analytics, and productivity insights to help you achieve your goals.",
  openGraph: {
    title: "Progressly Features - Time Tracking & Productivity Tools",
    description: "Discover Progressly's powerful features: AI-powered time tracking, goal setting, progress analytics, and productivity insights to help you achieve your goals.",
    url: "https://progressly-app.vercel.app/features",
  },
  twitter: {
    title: "Progressly Features - Time Tracking & Productivity Tools",
    description: "Discover Progressly's powerful features: AI-powered time tracking, goal setting, progress analytics, and productivity insights to help you achieve your goals.",
  },
};

const FEATURES = [
  { title: "Focus timer", body: "Pick a subject, tap start, and your session is logged when you stop. It keeps running across devices." },
  { title: "100-day grid", body: "One square per day. Hit your study target and it fills in, so your streak is something you can see." },
  { title: "AI coach", body: "Ask what to revise next or how your week went. The coach reads your sessions and your plan before it answers." },
  { title: "Analytics that stay honest", body: "Daily totals, weekly trends and target-versus-actual, all computed from the sessions you logged." },
];

export default function FeaturesPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-12">
      <h1 className="text-[32px] font-extrabold leading-tight tracking-tight text-ink">
        Built for a 100-day exam sprint
      </h1>
      <ul className="mt-8 grid gap-4 md:grid-cols-2">
        {FEATURES.map((f) => (
          <li key={f.title} className="rounded-2xl bg-surface p-5 shadow-[inset_0_0_0_1px_var(--line)]">
            <h2 className="text-lg font-bold text-ink">{f.title}</h2>
            <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">{f.body}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
