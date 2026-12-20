import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

import DashboardClientPage from "./DashboardClientPage";

export default async function DashboardPage() {
  // The middleware already blocks signed-out users; this is a second check.
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect('/');
  }

  return <DashboardClientPage />;
}
