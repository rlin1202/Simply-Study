import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { expandHex, type Hex, hexToHsv, hsvToHex, inkOn } from "@/lib/tasks/color";
import { TAG_COLOR_HEX } from "@/lib/tasks/tag-colors";

/** Every 17th level per channel, which is each pair of equal digits: 16 × 16 × 16 colors. */
const levels = [..."0123456789abcdef"].map((digit) => digit + digit);
const allColors = levels.flatMap((red) =>
  levels.flatMap((green) => levels.map((blue) => `#${red}${green}${blue}` as Hex)),
);

describe("hex and HSV", () => {
  it.each([
    ["#ff0000", 0, 100, 100],
    ["#00ff00", 120, 100, 100],
    ["#0000ff", 240, 100, 100],
    ["#ffffff", 0, 0, 100],
    ["#000000", 0, 0, 0],
    ["#408080", 180, 50, 50.2],
  ])("reads %s", (hex, hue, saturation, value) => {
    const hsv = hexToHsv(hex as Hex);
    expect(hsv.hue).toBeCloseTo(hue);
    expect(hsv.saturation).toBeCloseTo(saturation);
    expect(hsv.value).toBeCloseTo(value, 1);
  });

  it("gives every color back unchanged", () => {
    const changed = [...allColors, "#7c3aed" as Hex, "#010203" as Hex].filter(
      (hex) => hsvToHex(hexToHsv(hex)) !== hex,
    );
    expect(changed).toEqual([]);
  });

  it("treats both ends of the hue slider as the same red", () => {
    expect(hsvToHex({ hue: 360, saturation: 100, value: 100 })).toBe("#ff0000");
  });
});

it("expands only a complete short code", () => {
  expect(["#7aF", "#7af0", "#7c3aed", "#xyz"].map(expandHex)).toEqual([
    "#77aaFF",
    "#7af0",
    "#7c3aed",
    "#xyz",
  ]);
});

/** WCAG 2.2, written out separately from the code under test. */
function contrast(hex: Hex, ink: "dark" | "light") {
  const [red, green, blue] = [1, 3, 5].map((at) => {
    const level = Number(`0x${hex.slice(at, at + 2)}`) / 255;
    return level <= 0.04045 ? level / 12.92 : Math.pow((level + 0.055) / 1.055, 2.4);
  });
  const background = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  return ink === "light" ? 1.05 / (background + 0.05) : (background + 0.05) / 0.05;
}

it("keeps text at 4.5:1 on every color", () => {
  expect(allColors.filter((hex) => contrast(hex, inkOn(hex)) < 4.5)).toEqual([]);
});

it("starts from the same colors as the light theme", () => {
  const css = readFileSync("app/globals.css", "utf8");
  const light = css.slice(css.indexOf(":root {"), css.indexOf(".dark {"));
  const token = (name: string) => light.match(new RegExp(`--${name}: (#\\w{6})`))?.[1].toLowerCase();
  expect(TAG_COLOR_HEX).toEqual({
    neutral: token("muted-foreground"),
    info: token("status-info"),
    success: token("status-success"),
    warning: token("status-warning"),
    danger: token("status-danger"),
  });
});
