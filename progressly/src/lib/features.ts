/**
 * Feature flags. NEXT_PUBLIC_* values are inlined at build time, so the
 * property must be read literally (no dynamic lookup) for this to work in the browser.
 *
 * COACH_ENABLED: the AI coach (/chat) is hidden unless NEXT_PUBLIC_COACH_ENABLED=true.
 * The coach code stays in the repo; only its entry points are gated.
 */
export const COACH_ENABLED = process.env.NEXT_PUBLIC_COACH_ENABLED === 'true';
