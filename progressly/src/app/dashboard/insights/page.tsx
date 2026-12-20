import { redirect } from 'next/navigation';

// The day breakdown moved into Analytics.
export default function InsightsPage() {
  redirect('/analytics');
}
