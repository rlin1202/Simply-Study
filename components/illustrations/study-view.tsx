import { cn } from "cn";
import { useId } from "react";

import type { PartOfDay } from "@/lib/home/greeting";

/** Where each tree stands on the front hill, and how large it is. */
const TREES = [
  { x: 1040, y: 304, scale: 1.05 },
  { x: 1098, y: 304, scale: 0.8 },
  { x: 1156, y: 306, scale: 1.15 },
];
// On a phone the first one would sit behind the date.
const STARS = [
  [782, 84],
  [1000, 96],
  [1080, 130],
  [1146, 90],
];

/** Moves the sun or the moon to the right of the date on a phone, and makes it smaller. */
const phonePlace = "max-md:[transform:translate(410px,82px)_scale(.8)]";

/**
 * A house in the hills, for decoration only. `data-scene` picks the colors in app/globals.css.
 * The dark theme always shows the evening, so a bright sky never glares there.
 *
 * It fills its box from the bottom right, where the house is. Text may sit on the upper half, on
 * the left, in `text-scene-foreground`.
 */
export function StudyView({ time, className }: { time: PartOfDay; className?: string }) {
  const id = useId();
  return (
    <svg
      aria-hidden
      data-scene={time}
      viewBox="0 0 1200 360"
      preserveAspectRatio="xMaxYMax slice"
      className={className}
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--scene-sky-top)" />
          <stop offset=".55" stopColor="var(--scene-sky-middle)" />
          <stop offset="1" stopColor="var(--scene-sky-bottom)" />
        </linearGradient>
      </defs>
      <path d="M0 0h1200v360H0z" fill={`url(#${id})`} />
      {time !== "evening" && (
        <circle cx="900" cy="118" r="34" className={cn("fill-scene-light dark:hidden", phonePlace)} />
      )}
      <g className={time === "evening" ? "fill-scene-light" : "hidden fill-scene-light dark:block"}>
        {STARS.map(([cx, cy]) => (
          <circle key={cx} cx={cx} cy={cy} r="2.2" className="max-md:first:hidden" />
        ))}
        <path d="M911 100a32 32 0 1 0 19 41 25.6 25.6 0 0 1-19-41z" className={phonePlace} />
      </g>
      <path
        d="M0 262C160 190 300 214 430 236S700 150 860 186 1080 250 1200 196V360H0z"
        className="fill-scene-hill-back"
      />
      <path
        d="M0 300C200 240 380 292 560 282S900 214 1200 268V360H0z"
        className="fill-scene-hill-middle"
      />
      <path
        d="M0 338C260 296 520 326 760 312S1080 284 1200 306V360H0z"
        className="fill-scene-hill-front"
      />
      {TREES.map(({ x, y, scale }) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${scale})`}>
          <path d="M-4-16h8V0h-8z" className="fill-scene-trunk" />
          <path d="M0-84-19-44h8l-15 32h52L11-44h8z" className="fill-scene-tree" />
        </g>
      ))}
      <path d="M906 226h14v30h-14zM830 268l58-44 58 44z" className="fill-scene-roof" />
      <path d="M842 268h92v46h-92z" className="fill-scene-wall" />
      <path d="M856 278h24v20h-24z" className="fill-scene-window" />
      <path d="M868 278v20M856 288h24" strokeWidth="2.5" className="stroke-scene-wall" />
      <path d="M900 280h20v34h-20z" className="fill-scene-door" />
      <circle cx="915" cy="298" r="2" className="fill-scene-window" />
    </svg>
  );
}
