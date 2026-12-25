/** Names of badge styles, not colors, so a tag suits both the light and the dark theme. */
export const TAG_COLORS = ["neutral", "info", "success", "warning", "danger"] as const;
export type TagColor = (typeof TAG_COLORS)[number];

/** The database column is plain text, so an unknown value falls back to neutral. */
export const toTagColor = (token: string): TagColor =>
  TAG_COLORS.find((color) => color === token) ?? "neutral";
