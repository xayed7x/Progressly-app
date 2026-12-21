/** Builds Gemini multi-turn `contents` from stored messages. Pure. */

export interface StoredMessage {
  role: string; // 'user' | 'assistant' | 'ai' | 'model'
  content: string;
}

export interface GeminiContent {
  role: 'user' | 'model';
  parts: { text: string }[];
}

export function toGeminiRole(role: string): 'user' | 'model' {
  return role.toLowerCase() === 'user' ? 'user' : 'model';
}

/**
 * Takes the last `limit` messages (oldest first) and returns Gemini contents.
 * Gemini requires alternating roles starting with 'user', so consecutive messages
 * with the same role are merged and a leading 'model' turn is dropped.
 */
export function buildGeminiHistory(messages: StoredMessage[], limit: number): GeminiContent[] {
  const recent = messages.filter((m) => m.content && m.content.trim()).slice(-limit);
  const out: GeminiContent[] = [];
  for (const m of recent) {
    const role = toGeminiRole(m.role);
    const last = out[out.length - 1];
    if (last && last.role === role) {
      last.parts[0].text += `\n\n${m.content}`;
    } else {
      out.push({ role, parts: [{ text: m.content }] });
    }
  }
  while (out.length > 0 && out[0].role !== 'user') out.shift();
  return out;
}

/**
 * History plus the newest message. If older user messages never got a reply they stay
 * in the conversation as context only, and the newest message is marked as the one to
 * answer. Pure.
 */
export function buildChatContents(previous: StoredMessage[], latest: string, limit: number): GeminiContent[] {
  const contents = buildGeminiHistory(previous, limit);
  const last = contents[contents.length - 1];
  if (last && last.role === 'user') {
    last.parts[0].text =
      `Earlier messages from the user that were never answered (context only, do not reply to them separately):\n${last.parts[0].text}\n\n` +
      `The user's LATEST message - reply to this one:\n${latest}`;
  } else {
    contents.push({ role: 'user', parts: [{ text: latest }] });
  }
  return contents;
}
