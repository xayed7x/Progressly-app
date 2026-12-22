/**
 * The public contact address comes from the CONTACT_EMAIL env var. Nothing in the code base hard-codes one.
 * Until it is set, no email is shown anywhere and web push stays off (push services need a contact).
 */
export function contactEmail(env: Record<string, string | undefined> = process.env): string | null {
  const v = env.CONTACT_EMAIL?.trim();
  return v && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : null;
}

/** VAPID "subject": VAPID_SUBJECT if set, otherwise mailto:CONTACT_EMAIL. */
export function vapidSubject(env: Record<string, string | undefined> = process.env): string | null {
  const explicit = env.VAPID_SUBJECT?.trim();
  if (explicit) return explicit;
  const email = contactEmail(env);
  return email ? `mailto:${email}` : null;
}
