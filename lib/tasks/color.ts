/**
 * Color math for the tag color picker. Everything here is O(1).
 *
 * The picker works in HSV and not in RGB, because its three controls are the three axes: the square
 * is saturation (across) and value, or brightness (up), and the slider is the hue.
 */

export type Hex = `#${string}`;

/** `hue` is 0 to 360, `saturation` and `value` are 0 to 100. Fractions are kept, so a hex survives. */
export interface Hsv {
  hue: number;
  saturation: number;
  value: number;
}

/** Exactly what the database may hold, apart from the letter case. */
export const isHex = (text: string): text is Hex => /^#[0-9a-f]{6}$/i.test(text);

/** "#7af" is short for "#77aaff", as in CSS. */
export const expandHex = (text: string): string =>
  /^#[0-9a-f]{3}$/i.test(text) ? text.replace(/[0-9a-f]/gi, "$&$&") : text;

const toRgb = (hex: Hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);

export function hexToHsv(hex: Hex): Hsv {
  const [red, green, blue] = toRgb(hex);
  const max = Math.max(red, green, blue);
  const range = max - Math.min(red, green, blue);
  let sector = 0;
  // A gray has no hue, so it gets 0.
  if (range > 0) {
    if (max === red) sector = ((green - blue) / range + 6) % 6;
    else if (max === green) sector = (blue - red) / range + 2;
    else sector = (red - green) / range + 4;
  }
  return {
    hue: sector * 60,
    saturation: max === 0 ? 0 : (range / max) * 100,
    value: max * 100,
  };
}

export function hsvToHex({ hue, saturation, value }: Hsv): Hex {
  const channel = (offset: number) => {
    const sector = (offset + hue / 60) % 6;
    // 1 where this channel is missing from the pure hue, 0 where it is full.
    const missing = Math.max(0, Math.min(sector, 4 - sector, 1));
    const level = (value / 100) * (1 - (saturation / 100) * missing);
    return Math.round(level * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(5)}${channel(3)}${channel(1)}`;
}

/** Relative luminance from WCAG 2.2: 0 for black, 1 for white. */
function luminance(hex: Hex): number {
  const [red, green, blue] = toRgb(hex).map((level) =>
    level <= 0.04045 ? level / 12.92 : ((level + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/**
 * Whether black or white text is easier to read on a color. The better one always has a contrast of
 * at least 4.58:1, because the two are equal at that point. It has to be pure black: the app's own
 * dark gray would drop to 4:1 there.
 */
export function inkOn(hex: Hex): "dark" | "light" {
  const level = luminance(hex) + 0.05;
  return level / 0.05 >= 1.05 / level ? "dark" : "light";
}
