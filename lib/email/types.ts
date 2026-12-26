export interface Email {
  to: string;
  subject: string;
  /** Plain text only. HTML would need escaping, because some of it comes from strangers. */
  text: string;
}

export interface EmailService {
  name: string;
  /** Rejects with a message that is safe to log: it never holds the address or the text. */
  send(email: Email): Promise<void>;
}

export const SEND_TIMEOUT_MS = 10_000;
