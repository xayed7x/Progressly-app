import type { Metadata } from 'next';
import { LegalContact, LegalPage } from '../_components/LegalPage';
import { contactEmail } from '@/lib/contact';

export const metadata: Metadata = { title: 'Terms | Progressly', description: 'The simple rules for using Progressly.' };
export const dynamic = 'force-dynamic';

export default function TermsPage() {
  return (
    <LegalPage title="Terms" updated="22 December 2026">
      <p>These are the simple rules for using Progressly. By creating an account you agree to them.</p>

      <h2>Using the app</h2>
      <ul>
        <li>Progressly helps you track study time. It is free to use today; features may change.</li>
        <li>You must be old enough to agree to these terms where you live, or have a parent or guardian&apos;s permission.</li>
        <li>Keep your login to yourself. You are responsible for what happens under your account.</li>
        <li>Be kind to your study buddies. Do not use the app to harass anyone, to cheat the system, or to try to break it.</li>
      </ul>

      <h2>The AI coach</h2>
      <p>
        The coach is an AI. It can be wrong and it is not a teacher, doctor or counsellor. Use it as a study helper, check anything important, and talk to a real person if you are struggling.
        If you are in crisis, please contact a trusted person or your local emergency number.
      </p>

      <h2>Your content</h2>
      <p>Your study data is yours. You give us permission to store it and show it to the buddies you choose, only to run the app. You can download or delete it any time in Settings &gt; Privacy &amp; data.</p>

      <h2>No guarantees</h2>
      <p>We do our best, but the app is provided &ldquo;as is&rdquo;. It may be unavailable at times, and we cannot promise any exam result. To the extent the law allows, we are not liable for losses from using it.</p>

      <h2>Ending things</h2>
      <p>You can delete your account whenever you like. We may suspend accounts that break these rules.</p>

      <p>How we handle your data is explained in the <a href="/privacy">Privacy page</a>.</p>
      <LegalContact email={contactEmail()} />
    </LegalPage>
  );
}
