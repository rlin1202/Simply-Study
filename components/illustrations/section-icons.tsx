import { cn } from "cn";

/**
 * One small drawing per section, always next to the section's name, so screen readers skip them.
 * The fills are the `--art-*` tokens in app/globals.css and look the same in both themes.
 *
 * The `…Shapes` are the same drawings without their <svg>, for the desk on the landing page. They
 * fill a 32 by 32 square and need `strokeLinecap="round"` on a parent.
 */
export type SectionIcon = (props: { className?: string; "aria-hidden"?: boolean }) => React.ReactNode;

function Drawing({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 32 32"
      fill="none"
      strokeLinecap="round"
      className={cn("size-6.5 shrink-0", className)}
    >
      {children}
    </svg>
  );
}

export const HomeArt: SectionIcon = ({ className }) => (
  <Drawing className={className}>
    <path d="M4 14 16 4l12 10v13H4z" className="fill-art-coral" />
    <path d="M1 15 16 2l15 13-3 2L16 7 4 17z" className="fill-art-coral-dark" />
    <path d="M13 18h7v9h-7z" className="fill-art-cream" />
  </Drawing>
);

export const TasksShapes = () => (
  <>
    <rect x="5" y="4" width="22" height="25" rx="4" className="fill-art-green" />
    <rect x="8" y="8" width="16" height="18" rx="2" className="fill-art-green-light" />
    <rect x="11" y="2" width="10" height="6" rx="3" className="fill-art-green-dark" />
    <path d="M14.5 14h6M14.5 20h6" strokeWidth="2.4" className="stroke-art-green-dark" />
    <circle cx="11.2" cy="14" r="1.5" className="fill-art-coral" />
    <circle cx="11.2" cy="20" r="1.5" className="fill-art-coral" />
  </>
);

export const TasksArt: SectionIcon = ({ className }) => (
  <Drawing className={className}>
    <TasksShapes />
  </Drawing>
);

export const CalendarShapes = () => (
  <>
    <rect x="3" y="5" width="26" height="24" rx="5" className="fill-art-blue-light" />
    <path d="M8 5h16a5 5 0 0 1 5 5v3H3v-3a5 5 0 0 1 5-5z" className="fill-art-blue" />
    <path d="M10 2v6M22 2v6" strokeWidth="3" className="stroke-art-blue-dark" />
    <rect x="17" y="18" width="7" height="6" rx="2" className="fill-art-coral" />
    <path d="M8 18h5M8 23h5" strokeWidth="2.4" className="stroke-art-blue-medium" />
  </>
);

export const CalendarArt: SectionIcon = ({ className }) => (
  <Drawing className={className}>
    <CalendarShapes />
  </Drawing>
);

export const NotesShapes = () => (
  <>
    <rect x="6" y="3" width="21" height="26" rx="4" className="fill-art-yellow" />
    <path d="M6 7a4 4 0 0 1 4-4h2v26h-2a4 4 0 0 1-4-4z" className="fill-art-yellow-dark" />
    <path d="M16 10h7M16 15h7M16 20h4" strokeWidth="2.2" className="stroke-art-yellow-dark" />
  </>
);

export const NotesArt: SectionIcon = ({ className }) => (
  <Drawing className={className}>
    <NotesShapes />
  </Drawing>
);

export const JournalShapes = () => (
  <>
    <path
      d="M2 7c5-3 10-2 14 1 4-3 9-4 14-1v19c-5-2-10-2-14 1-4-3-9-3-14-1z"
      className="fill-art-purple"
    />
    <path
      d="M5 8c4-2 8-1 11 1v15c-3-2-7-3-11-1zM27 8c-4-2-8-1-11 1v15c3-2 7-3 11-1z"
      className="fill-art-purple-light"
    />
    <path d="M21 5h4v10l-2-2-2 2z" className="fill-art-coral" />
  </>
);

export const JournalArt: SectionIcon = ({ className }) => (
  <Drawing className={className}>
    <JournalShapes />
  </Drawing>
);

export const FocusShapes = () => (
  <>
    <path d="M14.5 3h3v5h-3z" className="fill-art-blue-dark" />
    <rect x="12" y="1" width="8" height="4" rx="1.5" className="fill-art-blue-dark" />
    <circle cx="16" cy="18" r="12" className="fill-art-blue" />
    <circle cx="16" cy="18" r="8.5" className="fill-art-blue-light" />
    <path d="M16 18V9.5a8.5 8.5 0 0 1 8.5 8.5z" className="fill-art-coral" />
    <circle cx="16" cy="18" r="2" className="fill-art-blue-dark" />
  </>
);

export const FocusArt: SectionIcon = ({ className }) => (
  <Drawing className={className}>
    <FocusShapes />
  </Drawing>
);

/** Two cards, one behind the other. */
export const FlashcardsArt: SectionIcon = ({ className }) => (
  <Drawing className={className}>
    <rect x="9" y="3" width="19" height="15" rx="3.5" transform="rotate(9 18 10)" className="fill-art-pink-dark" />
    <rect x="3" y="11" width="23" height="17" rx="3.5" className="fill-art-pink" />
    <rect x="6" y="14" width="17" height="11" rx="1.5" className="fill-art-pink-light" />
    <path d="M10 18h9M10 21.5h5" strokeWidth="2.2" className="stroke-art-pink-dark" />
  </Drawing>
);
