import { cn } from "cn";

/** The app's icon, next to its name. The same drawing as docs/assets/icon.svg, so change both. */
export function AppIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 32 32" className={cn("size-8 shrink-0", className)}>
      <rect width="32" height="32" rx="8" className="fill-art-pink-light" />
      <path
        d="M8 15h16v10.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 8 25.5z"
        className="fill-art-white"
      />
      <path d="M13 18.5h6V27h-6z" className="fill-art-yellow" />
      <path
        d="M16 11.1c3 .3 7.5 3.8 9.6 7.8l2-2.8L16 7.9 4.4 16.1l2 2.8c2.1-4 6.6-7.5 9.6-7.8z"
        className="fill-art-white"
      />
      <path
        d="M16 4.2c4.2 1.2 9.3 5 12.8 9.6l-2.5 3.2C23.5 13.4 19.5 10.5 16 9.6c-3.5.9-7.5 3.8-10.3 7.4l-2.5-3.2C6.7 9.2 11.8 5.4 16 4.2z"
        className="fill-art-pink"
      />
      <path
        d="M16 5.2v3.6"
        strokeWidth="1.3"
        strokeLinecap="round"
        className="stroke-art-pink-light"
      />
    </svg>
  );
}
