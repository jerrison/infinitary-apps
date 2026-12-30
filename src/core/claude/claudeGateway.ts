import { cutText } from "@shared/textCut";

/**
 * A 401 from an address Claude Code's settings name
 * (docs/claude-client.md, "Access a company set up"): the words that came
 * back, for every surface that names the refusal.
 */

/** Room for a gateway's reason, not for a page it answered with. */
const GATEWAY_SAID_LIMIT = 300;

/**
 * What came back with the 401, without what the client wrote around it:
 * "Failed to authenticate. API Error: 401 <words>", where the words can be
 * the API's own error body.
 */
export function gatewaySaid(error: string): string {
  const words = error.replace(/^.*?API Error:\s*(?:401\b\s*)?/s, "").trim();
  const said = (bodyMessage(words) ?? words).replace(/\s+/g, " ").trim();
  return said ? cutText(said, GATEWAY_SAID_LIMIT) : "HTTP 401";
}

function bodyMessage(words: string): string | undefined {
  if (!words.startsWith("{")) return undefined;
  try {
    const body = JSON.parse(words) as { error?: unknown; message?: unknown } | null;
    const error = body?.error;
    const message =
      typeof error === "string"
        ? error
        : ((error as { message?: unknown })?.message ?? body?.message);
    return typeof message === "string" ? message : undefined;
  } catch {
    return undefined;
  }
}

/**
 * A message that reports a failure, with the client's private values taken
 * out of its words: those reach the feed, the task's record and cards. Any
 * other message is passed on as it is.
 */
export function failureSaid(message: unknown, shown: (text: string) => string): unknown {
  const { type, error, is_error } = (message ?? {}) as Record<string, unknown>;
  const failed = type === "result" ? is_error === true : type === "assistant" && Boolean(error);
  if (!failed) return message;
  const written = JSON.stringify(message);
  const clean = shown(written);
  return clean === written ? message : JSON.parse(clean);
}
