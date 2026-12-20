import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Contact Us - Get Support & Feedback",
  description: "Get in touch with the Progressly team. We're here to help you maximize your productivity and achieve your goals. Contact us for support, feedback, or questions.",
  openGraph: {
    title: "Contact Progressly - Get Support & Feedback",
    description: "Get in touch with the Progressly team. We're here to help you maximize your productivity and achieve your goals. Contact us for support, feedback, or questions.",
    url: "https://progressly-app.vercel.app/contact",
  },
  twitter: {
    title: "Contact Progressly - Get Support & Feedback", 
    description: "Get in touch with the Progressly team. We're here to help you maximize your productivity and achieve your goals. Contact us for support, feedback, or questions.",
  },
};

export default function ContactPage() {
  const rows = [
    { label: "Support", value: "support@progressly-app.com" },
    { label: "General questions", value: "hello@progressly-app.com" },
    { label: "Twitter", value: "@progressly_app" },
  ];
  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-12">
      <h1 className="text-[32px] font-extrabold leading-tight tracking-tight text-ink">Get in touch</h1>
      <p className="mt-3 text-base text-ink-muted">
        Stuck on something, or have an idea that would help your study sprint? Write to us.
      </p>
      <dl className="mt-8 divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-[inset_0_0_0_1px_var(--line)]">
        {rows.map((r) => (
          <div key={r.label} className="flex min-h-[56px] flex-col justify-center px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <dt className="text-sm text-ink-muted">{r.label}</dt>
            <dd className="text-[15px] font-medium text-ink">{r.value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-6 text-sm text-ink-muted">We usually reply within 24 hours.</p>
    </main>
  );
}
