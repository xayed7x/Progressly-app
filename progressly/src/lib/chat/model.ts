/** Free-tier default; override with the GEMINI_MODEL env var. */
export const DEFAULT_CHAT_MODEL = 'gemini-2.5-flash-lite';

export function resolveChatModel(env: string | undefined): string {
  const name = env?.trim();
  return name ? name : DEFAULT_CHAT_MODEL;
}

/**
 * Only the 2.5 Flash family accepts `thinkingBudget: 0` (thinking off). Other models
 * (2.0, 1.5, 2.5 Pro, Gemma...) reject or ignore thinkingConfig, so we omit it there
 * rather than let the request fail.
 */
export function supportsThinkingOff(model: string): boolean {
  return /^(models\/)?gemini-2\.5-flash/i.test(model);
}
