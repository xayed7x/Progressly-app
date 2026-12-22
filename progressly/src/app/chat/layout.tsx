import { redirect } from 'next/navigation';
import { COACH_ENABLED } from '@/lib/features';
import { MotionRoot } from './MotionRoot';

/** The coach is behind NEXT_PUBLIC_COACH_ENABLED; while it is off, /chat goes home. */
export default function ChatLayout({ children }: { children: React.ReactNode }) {
  if (!COACH_ENABLED) redirect('/dashboard');
  return <MotionRoot>{children}</MotionRoot>;
}
