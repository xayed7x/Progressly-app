/**
 * AI-coach limits. Pure constants (safe to import anywhere).
 * CHAT_DAILY_LIMIT MUST match the constant inside consume_chat_message() in
 * migrations/010_ai.sql (consume_chat_message) - the database is what enforces it.
 */
export const CHAT_DAILY_LIMIT = 15;
/** How many previous messages are sent to the model as real multi-turn history. */
export const CHAT_HISTORY_MESSAGES = 10;
export const CHAT_MAX_OUTPUT_TOKENS = 1024;
export const CHAT_MAX_MESSAGE_CHARS = 2000;
/** A conversation older than this starts a new one. */
export const CONVERSATION_REUSE_DAYS = 3;

export const CHAT_LIMIT_MESSAGE =
  "You've reached today's limit of 15 messages with Progresso. Your quota resets tomorrow - " +
  'in the meantime, your dashboard has everything you need to keep going. 🌱';
export const CHAT_BUSY_MESSAGE =
  "Progresso is a bit busy right now. Please try again in a moment.";
export const CHAT_QUOTA_MESSAGE = 'Coach is resting for a bit - please try again in a few minutes.';
/** Appended when the model stops in the middle of an answer. */
export const CHAT_CUT_OFF_NOTE = '(answer cut off - please ask again)';
export const CHAT_FAILURE_MESSAGE =
  "Sorry, I couldn't answer that just now. Please try again in a moment.";
