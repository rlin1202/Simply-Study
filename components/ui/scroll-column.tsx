"use client";

import { useId, useLayoutEffect, useRef } from "react";
import { cn } from "cn";

import { insetFocusRing } from "./styles";

/**
 * One column of a picker that is scrolled to its value, like the hour of an alarm clock. The row
 * in the middle is the value. Tapping a row or the arrow keys work too, so nobody has to scroll.
 *
 * `index` is the row in the middle. With `isChosen` false it is only where the column starts, and
 * nothing counts as selected yet.
 */
export function ScrollColumn({
  label,
  rows,
  index,
  isChosen,
  onChoose,
}: {
  label: string;
  rows: string[];
  index: number;
  isChosen: boolean;
  onChoose: (index: number) => void;
}) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);

  /** 0 while the column is hidden. Rows are higher on touch screens, so it is always measured. */
  const rowHeight = () => list.current?.querySelector<HTMLElement>("[role=option]")?.offsetHeight ?? 0;
  const middleRow = (height: number) => Math.round(list.current!.scrollTop / height);

  useLayoutEffect(() => {
    const height = rowHeight();
    // While someone scrolls, their row is already in the middle. Moving it would fight the finger.
    if (height && middleRow(height) !== index) list.current!.scrollTop = index * height;
  }, [index]);

  function onScroll() {
    const height = rowHeight();
    if (!height) return;
    const middle = Math.min(Math.max(middleRow(height), 0), rows.length - 1);
    // Also false for the scrolling done above, which therefore never counts as a choice.
    if (middle !== index) onChoose(middle);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    const target = {
      ArrowUp: index - 1,
      ArrowDown: index + 1,
      PageUp: index - 10,
      PageDown: index + 10,
      Home: 0,
      End: rows.length - 1,
      Enter: index,
      " ": index,
    }[event.key];
    if (target === undefined) return;
    // The browser would also scroll the column by itself.
    event.preventDefault();
    onChoose(Math.min(Math.max(target, 0), rows.length - 1));
  }

  return (
    <div
      ref={list}
      role="listbox"
      aria-label={label}
      aria-activedescendant={`${id}-${index}`}
      tabIndex={0}
      onScroll={onScroll}
      onKeyDown={onKeyDown}
      className={cn(
        // Three rows high, with one empty row at each end so that the first and last can be in the middle.
        "relative h-27 flex-1 snap-y snap-mandatory overflow-y-auto overscroll-contain rounded-md py-9 [scrollbar-width:none] touch:h-33 touch:py-11",
        insetFocusRing,
      )}
    >
      {rows.map((row, i) => (
        <div
          key={row}
          id={`${id}-${i}`}
          role="option"
          aria-selected={isChosen && i === index}
          onClick={() => onChoose(i)}
          className="flex h-9 cursor-default snap-center items-center justify-center rounded-md text-sm text-muted-foreground tabular-nums select-none hover:bg-accent hover:text-accent-foreground aria-selected:bg-primary aria-selected:font-bold aria-selected:text-primary-foreground forced-colors:aria-selected:border-2 touch:h-11 touch:text-base"
        >
          {row}
        </div>
      ))}
    </div>
  );
}
