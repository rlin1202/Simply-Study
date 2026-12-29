/** Never a script: a link can come from pasted text. */
export const isSafeAddress = (address: string) => /^(?:https?:\/\/|mailto:)\S+$/i.test(address);

/** Turns what someone types into an address, or null if it can't be one. */
export function toAddress(typed: string): string | null {
  const text = typed.trim();
  if (/^[^\s@/:]+@[^\s@/:]+\.[^\s@/:]+$/.test(text)) return `mailto:${text}`;
  const address = /^[a-z][a-z\d+.-]*:/i.test(text) && !/^[^/]+:\d/.test(text) ? text : `https://${text}`;
  if (!isSafeAddress(address)) return null;
  try {
    const { protocol, hostname } = new URL(address);
    return protocol === "mailto:" || hostname.includes(".") || hostname === "localhost"
      ? address
      : null;
  } catch {
    return null;
  }
}
