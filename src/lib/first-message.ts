/**
 * The craving typed on the landing page, handed to the chat to send as its
 * first message. It travels in sessionStorage and not in the URL, so a link
 * from somewhere else can never make a signed-in user say something to Genie.
 */
const KEY = "genie:first-message";

export function leaveFirstMessage(text: string) {
  if (text.trim()) sessionStorage.setItem(KEY, text.trim());
}

/** Returns the message once; a second call (or a reload) finds nothing. */
export function takeFirstMessage(): string | null {
  const text = sessionStorage.getItem(KEY);
  sessionStorage.removeItem(KEY);
  return text;
}
