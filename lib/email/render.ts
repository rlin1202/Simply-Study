import type { Email } from "./types";

/** What an email says. Both versions are built from this, so they can't drift apart. */
export interface Message {
  subject: string;
  /** The time of day over the house, a picture in public/email. */
  scene: "morning" | "afternoon" | "evening" | "dusk";
  heading: string;
  paragraphs: string[];
  /** Under the paragraphs, each with a title of its own. */
  lists?: { title: string; items: string[] }[];
  /** The first one is the main action. */
  buttons: { label: string; url: string }[];
  /** Also writes out the address of the main button, for mail apps where it can't be pressed. */
  showsLink?: boolean;
  /** Smaller, under a line. */
  ending: string;
  /** Stops emails of this kind. Comes after the ending. */
  unsubscribe?: { label: string; url: string };
}

/*
 * Mail apps ignore stylesheets, CSS variables and most of modern CSS. So the layout is a table,
 * every style is inline, and the light theme's colors are written out again.
 */
const FOREGROUND = "#262124";
const MUTED_FOREGROUND = "#665D62";
const MUTED = "#F8F5F5";
const BORDER = "#EAE4E5";
const INPUT = "#83797E";
const PRIMARY = "#A8326F";
const WHITE = "#FFFFFF";
const FONT = "Nunito, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

/** For usernames, which can be wider than a small phone. The second one is for older mail apps. */
const BREAK_LONG_WORDS = "overflow-wrap: anywhere; word-break: break-word;";

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
const escape = (value: string) => value.replace(/[&<>"']/g, (character) => ESCAPES[character]);

/** `siteUrl` is where the pictures are, because mail apps only load them from the web. */
export function renderEmail(message: Message, siteUrl: string): Omit<Email, "to"> {
  return {
    subject: message.subject,
    text: toText(message),
    html: toHtml(message, siteUrl),
    ...(message.unsubscribe && { unsubscribeUrl: message.unsubscribe.url }),
  };
}

function toText({ paragraphs, lists = [], buttons, ending, unsubscribe }: Message): string {
  const written = lists.map(({ title, items }) =>
    [`${title}:`, ...items.map((item) => `- ${item}`)].join("\n"),
  );
  const links = buttons.map(({ label, url }) => `${label}:\n${url}`);
  const off = unsubscribe ? [`${unsubscribe.label}:\n${unsubscribe.url}`] : [];
  return [...paragraphs, ...written, ...links, ending, ...off].join("\n\n");
}

function toHtml(message: Message, siteUrl: string): string {
  const { subject, scene, heading, paragraphs, lists = [], buttons, showsLink, ending, unsubscribe } =
    message;
  const picture = (path: string) => escape(new URL(path, siteUrl).href);
  const small = `margin: 0; font-size: 14px; line-height: 21px; color: ${MUTED_FOREGROUND};`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escape(subject)}</title>
</head>
<body style="margin: 0; padding: 0; background: ${MUTED};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${MUTED}">
<tr><td align="center" style="padding: 20px 14px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${WHITE}" style="max-width: 560px; border: 1px solid ${BORDER}; border-radius: 20px; border-collapse: separate; font-family: ${FONT}; color: ${FOREGROUND}; text-align: left;">
<tr><td><img src="${picture(`/email/${scene}.png`)}" alt="" width="560" style="display: block; width: 100%; height: auto; border-radius: 19px 19px 0 0;"></td></tr>
<tr><td style="padding: 24px 22px 0; font-size: 18px; line-height: 26px; font-weight: 800;"><img src="${picture("/icon.png")}" alt="" width="26" height="26" style="vertical-align: middle; margin-right: 9px;">Simply Study</td></tr>
<tr><td style="padding: 18px 22px 0;"><h1 style="margin: 0; font-size: 30px; line-height: 35px; font-weight: 800;">${escape(heading)}</h1></td></tr>
${paragraphs
  .map(
    (paragraph) =>
      `<tr><td style="padding: 18px 22px 0;"><p style="margin: 0; font-size: 17px; line-height: 26px; ${BREAK_LONG_WORDS}">${escape(paragraph)}</p></td></tr>`,
  )
  .join("\n")}
${lists
  .map(
    ({ title, items }) =>
      `<tr><td style="padding: 18px 22px 0;"><h2 style="margin: 0; font-size: 17px; line-height: 26px; font-weight: 800;">${escape(title)}</h2><ul style="margin: 4px 0 0; padding: 0 0 0 22px; font-size: 17px; line-height: 26px; ${BREAK_LONG_WORDS}">${items.map((item) => `<li>${escape(item)}</li>`).join("")}</ul></td></tr>`,
  )
  .join("\n")}
<tr><td style="padding: 10px 22px 0;">${buttons.map(button).join(" ")}</td></tr>
${
  showsLink
    ? `<tr><td style="padding: 18px 22px 0;"><p style="${small}">Button not working? Open this link:<br><a href="${escape(buttons[0].url)}" style="color: ${PRIMARY}; word-break: break-all;">${escape(buttons[0].url)}</a></p></td></tr>`
    : ""
}
<tr><td style="padding: 24px 22px 26px;"><p style="${small} ${BREAK_LONG_WORDS} border-top: 1px solid ${BORDER}; padding-top: 16px;">${escape(ending)}${unsubscribe ? ` <a href="${escape(unsubscribe.url)}" style="color: ${PRIMARY};">${escape(unsubscribe.label)}</a>` : ""}</p></td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

function button({ label, url }: Message["buttons"][number], index: number): string {
  const colors =
    index === 0
      ? `background: ${PRIMARY}; color: ${WHITE}; border: 1px solid ${PRIMARY};`
      : `background: ${WHITE}; color: ${FOREGROUND}; border: 1px solid ${INPUT};`;
  return `<a href="${escape(url)}" style="display: inline-block; margin-top: 8px; padding: 12px 25px; border-radius: 14px; font-size: 17px; line-height: 24px; font-weight: 800; text-decoration: none; ${colors}">${escape(label)}</a>`;
}
