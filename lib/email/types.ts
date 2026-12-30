export interface Email {
  to: string;
  subject: string;
  /** For mail apps that don't show HTML, and for the terminal of a local server. */
  text: string;
  /** Says the same as `text`. Build both with renderEmail(), which also escapes what people typed. */
  html: string;
  /** A page that stops emails of this kind. Mail apps show a button for it next to the sender. */
  unsubscribeUrl?: string;
}

/**
 * No email gets through right now, whoever it is for: a refused sign-in, a used-up daily limit or
 * a service that doesn't answer. Any other error is about one email, such as an unknown address.
 */
export class EmailServiceDown extends Error {}

/** The header behind that button. */
export const unsubscribeHeader = ({ unsubscribeUrl }: Email): Record<string, string> =>
  unsubscribeUrl ? { "List-Unsubscribe": `<${unsubscribeUrl}>` } : {};

export interface EmailService {
  name: string;
  /** Rejects with a message that is safe to log: it never holds the address or the text. */
  send(email: Email): Promise<void>;
}

export const SEND_TIMEOUT_MS = 10_000;
