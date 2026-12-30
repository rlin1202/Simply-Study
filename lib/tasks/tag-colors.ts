import { type Hex, isHex } from "./color";

/** Names of badge styles, not colors, so they suit both the light and the dark theme. */
export const TAG_COLORS = ["neutral", "info", "success", "warning", "danger"] as const;
export type TagColor = (typeof TAG_COLORS)[number];

/** Without "danger", which would make a whole calendar look overdue. */
export const CALENDAR_COLORS = ["info", "success", "warning", "neutral"] as const;

/** The database column is plain text, so an unknown value falls back to neutral. */
export const toTagColor = (token: string): TagColor =>
  TAG_COLORS.find((color) => color === token) ?? "neutral";

/** What a tag can have: a named style, or any color as a hex code. */
export const isTagColor = (text: string): text is TagColor | Hex =>
  isHex(text) || TAG_COLORS.some((color) => color === text);

export const TAG_COLOR_NAMES: Record<TagColor, string> = {
  neutral: "Gray",
  info: "Blue",
  success: "Green",
  warning: "Yellow",
  danger: "Red",
};

/**
 * Where the color picker starts from a named style. The same as the light theme in
 * app/globals.css, which a test compares.
 */
export const TAG_COLOR_HEX: Record<TagColor, Hex> = {
  neutral: "#665d62",
  info: "#0969da",
  success: "#1a7f37",
  warning: "#8a5300",
  danger: "#a62a12",
};
