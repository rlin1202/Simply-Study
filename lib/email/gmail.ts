import { createTransport } from "nodemailer";

import { EmailServiceDown, SEND_TIMEOUT_MS, type Email, type EmailService, unsubscribeHeader } from "./types";

/**
 * Sends from a normal Gmail account. Gmail has no simple HTTP call for this, so it speaks SMTP,
 * the protocol mail servers use. `appPassword` is not the account's own password: Google makes
 * it for one app, and it can be revoked alone.
 */
export function gmail(user: string, appPassword: string): EmailService {
  return {
    name: "Gmail",
    async send(email: Email) {
      const { to, subject, text, html } = email;
      // One connection per email. A server that is put to sleep between requests, as on Vercel,
      // would find a shared one closed.
      const transport = createTransport({
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
        // Google shows the password in four groups, and the spaces are not part of it.
        auth: { user, pass: appPassword.replace(/\s/g, "") },
        connectionTimeout: SEND_TIMEOUT_MS,
        greetingTimeout: SEND_TIMEOUT_MS,
        socketTimeout: SEND_TIMEOUT_MS,
      });
      try {
        await transport.sendMail({
          // Gmail replaces any other sender address with the account's own.
          from: { name: "Simply Study", address: user },
          // An object is used as it is. A string would be searched for several addresses.
          to: { name: "", address: to },
          subject,
          text,
          html,
          headers: unsubscribeHeader(email),
        });
      } catch (error) {
        throw explain(error);
      } finally {
        transport.close();
      }
    },
  };
}

/** Gmail's own answer can repeat the address, so only its codes are used. */
function explain(error: unknown): Error {
  const { code, responseCode, response } = error as {
    code?: string;
    responseCode?: number;
    response?: string;
  };
  if (code === "EAUTH") {
    return new EmailServiceDown(
      `Gmail refused the sign-in (${responseCode}). Check GMAIL_USER and GMAIL_APP_PASSWORD, and look for a blocked sign-in at https://myaccount.google.com/notifications.`,
    );
  }
  // 5.4.5 is Gmail's code for "daily sending limit exceeded".
  if (response?.includes("5.4.5")) {
    return new EmailServiceDown(
      "Gmail's daily sending limit is reached. It sends again within 24 hours.",
    );
  }
  const message = `Gmail didn't send the email (${responseCode ?? code ?? "unknown error"}).`;
  // nodemailer's codes for a refused address and a refused text.
  const isAboutThisEmail = code === "EENVELOPE" || code === "EMESSAGE";
  return isAboutThisEmail ? new Error(message) : new EmailServiceDown(message);
}
