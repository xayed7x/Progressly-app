import type { Metadata } from 'next';
import { LegalContact, LegalPage } from '../_components/LegalPage';
import { contactEmail } from '@/lib/contact';

export const metadata: Metadata = { title: 'Privacy | Progressly', description: 'What Progressly stores, why, and how to download or delete it.' };
// Read CONTACT_EMAIL when the page is requested, so setting it needs no rebuild.
export const dynamic = 'force-dynamic';

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy" updated="22 December 2026">
      <p>Progressly is a study timer. This page says, in plain words, what it stores about you and what you can do about it.</p>

      <h2>What we store</h2>
      <ul>
        <li><b>Your account:</b> your email, name and photo from Google (or the email you signed up with).</li>
        <li><b>Your studying:</b> your subjects, daily target, exam date, study sessions (subject, start and end time), and your 100-day progress.</li>
        <li><b>Study buddies:</b> who you are connected to, and the display name you chose. Buddies see your study time and whether you are studying right now (you can switch that off). They never see notes, because there are none.</li>
        <li><b>Notifications:</b> your notification settings and the device address your browser gives us to send them. We keep a short log of what was sent so we do not send too many.</li>
        <li><b>The coach:</b> the messages you type to the AI coach, and its answers.</li>
        <li><b>Usage counts:</b> simple events such as &ldquo;opened the app&rdquo;, &ldquo;finished a session (minutes)&rdquo; or &ldquo;invited a friend&rdquo;, so we can see whether the app helps people study. We run this ourselves. There are no ad trackers and no third-party analytics.</li>
      </ul>

      <h2>The AI coach and AI texts</h2>
      <p>
        The coach, &ldquo;Plan my day&rdquo; and the AI-written notification texts use Google&apos;s Gemini API. When you use them, we send Google only what is needed:
        your own study numbers, your subject names, the days left to your exam, and your buddies&apos; totals that you can already see in the app, plus the message you typed to the coach.
        We never send your email. Do not type things you want to keep secret into the coach.
      </p>

      <h2>Who else handles your data</h2>
      <ul>
        <li><b>Supabase:</b> our database and sign-in.</li>
        <li><b>Vercel:</b> hosting.</li>
        <li><b>Google:</b> &ldquo;Continue with Google&rdquo; sign-in, and the Gemini API above.</li>
        <li><b>Your browser&apos;s push service</b> (for example Google, Apple or Mozilla): delivers notifications.</li>
      </ul>
      <p>We do not sell your data and we do not show ads.</p>

      <h2>Cookies</h2>
      <p>Only what is needed to keep you signed in, and your light/dark choice. No tracking cookies.</p>

      <h2>Your choices</h2>
      <ul>
        <li><b>Download your data:</b> Settings &gt; Privacy &amp; data &gt; Download my data (a JSON file).</li>
        <li><b>Delete your account:</b> Settings &gt; Privacy &amp; data &gt; Delete my account. This removes your sessions, subjects, buddies, notifications, coach messages, usage counts and your login. It cannot be undone.</li>
        <li><b>Notifications:</b> switch any of them off in Settings, or turn them off in your browser.</li>
        <li><b>Buddies:</b> remove a buddy any time; switch off &ldquo;Show when I&apos;m studying now&rdquo;.</li>
      </ul>

      <h2>How long we keep it</h2>
      <p>As long as your account exists. When you delete your account, it is deleted right away. Backups made by our database provider may take a little longer to expire.</p>

      <h2>Changes</h2>
      <p>If this page changes in a way that matters, we will say so in the app.</p>

      <LegalContact email={contactEmail()} />
    </LegalPage>
  );
}
