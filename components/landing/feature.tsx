import { cn } from "cn";

import type { SectionIcon } from "@/components/illustrations/section-icons";

/** One tool of the app in its own block of color. `className` sets the color and the width. */
export function Feature({
  id,
  icon: Icon,
  title,
  text,
  className,
  children,
}: {
  id: string;
  icon: SectionIcon;
  title: string;
  text: string;
  className: string;
  /** A picture of the tool, for sighted visitors only. */
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className={cn(
        "flex scroll-mt-12 flex-col justify-between gap-6 rounded-xl p-5 md:p-8",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-3">
          <h2 id={`${id}-title`} className="text-3xl font-extrabold tracking-tight text-balance">
            {title}
          </h2>
          <p className="max-w-[45ch] text-lg text-pretty">{text}</p>
        </div>
        <Icon className="size-16 md:size-24" />
      </div>
      <div aria-hidden>{children}</div>
    </section>
  );
}
