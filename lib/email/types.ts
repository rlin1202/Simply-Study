export interface Email {
  to: string;
  subject: string;
  /** For mail apps that don't show HTML, and for the terminal of a local server. */
  text: string;
  /** Says the same as `text`. Build both with renderEmail(), which also escapes what people typed. */
  html: string;
}

export interface EmailService {
  name: string;
  /** Rejects with a message that is safe to log: it never holds the address or the text. */
  send(email: Email): Promise<void>;
}

export const SEND_TIMEOUT_MS = 10_000;
