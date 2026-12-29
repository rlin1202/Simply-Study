import { cn } from "cn";

/** From very low to great. */
const MOUTHS = [
  "M8 17q4-5 8 0",
  "M8.5 16.5q3.5-2.5 7 0",
  "M8.5 15.5h7",
  "M8.5 14.5q3.5 3 7 0",
  "M7.5 13.5q4.5 6 9 0z",
];

/** A drawing only: say the mood in words next to it. */
export function MoodFace({
  level,
  isChosen = false,
  className,
}: {
  level: number;
  isChosen?: boolean;
  className?: string;
}) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={cn("size-6 shrink-0", className)}>
      <circle
        cx="12"
        cy="12"
        r="10"
        strokeWidth="1.6"
        className={isChosen ? "fill-journal stroke-journal" : "fill-journal-soft stroke-journal-edge"}
      />
      <g
        fill="none"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={isChosen ? "stroke-card" : "stroke-journal"}
      >
        <path d="M9 9.3v.8M15 9.3v.8" />
        <path d={MOUTHS[level - 1]} />
      </g>
    </svg>
  );
}
