import { redirect } from 'next/navigation';

/** The goal wizard is gone: new users set up on Home (Quick Setup). Old links keep working. */
export default function OnboardingPage(): never {
  redirect('/dashboard');
}
