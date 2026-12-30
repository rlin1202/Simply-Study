"use client";

import * as React from "react";
import { cn } from "cn";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { DayPicker } from "react-day-picker";

import { buttonVariants } from "./button";
import { focusRing } from "./styles";

const dayLabel = new Intl.DateTimeFormat("en-US", { dateStyle: "full" });

/** A month for picking a date. DayPicker supplies the grid roles and arrow-key movement. */
function Calendar({ className, classNames, labels, ...props }: React.ComponentProps<typeof DayPicker>) {
  return (
    <DayPicker
      showOutsideDays
      className={cn("w-fit", className)}
      classNames={{
        months: "relative",
        month: "flex flex-col gap-3 low:gap-1",
        nav: "absolute inset-x-0 top-0 z-10 flex justify-between",
        button_previous: cn(buttonVariants({ variant: "ghost", size: "icon" }), "low:h-9 low:min-h-9"),
        button_next: cn(buttonVariants({ variant: "ghost", size: "icon" }), "low:h-9 low:min-h-9"),
        month_caption: "flex h-9 items-center justify-center touch:h-11 low:h-9",
        caption_label: "text-sm font-bold",
        weekday: "size-9 min-[360px]:touch:w-11 text-xs font-medium text-muted-foreground low:h-5",
        day: "p-0 text-center",
        day_button: cn(
          // Seven days of 44px don't fit in the picker on the narrowest phones.
          "size-9 rounded-md text-sm tabular-nums touch:h-11 min-[360px]:touch:w-11 low:h-[clamp(1.5rem,calc((100dvh-10rem)/6),2.25rem)] hover:bg-accent hover:text-accent-foreground",
          // Six weeks fit in a low window, down to the 24px that a target needs at least.
          focusRing,
        ),
        outside: "text-muted-foreground",
        disabled: "opacity-50",
        today: "[&>button]:font-bold [&>button]:underline [&>button]:underline-offset-4",
        selected:
          "[&>button]:bg-primary [&>button]:text-primary-foreground [&>button]:hover:bg-primary-hover [&>button]:hover:text-primary-foreground forced-colors:[&>button]:border-2",
        ...classNames,
      }}
      labels={{
        // "January 15, 2027" instead of "15th", so that saying the number on the button works.
        labelDayButton: (date, { today, selected }) =>
          `${today ? "Today, " : ""}${dayLabel.format(date)}${selected ? ", selected" : ""}`,
        ...labels,
      }}
      components={{
        Chevron: ({ orientation }) =>
          orientation === "left" ? (
            <ChevronLeftIcon aria-hidden />
          ) : (
            <ChevronRightIcon aria-hidden />
          ),
      }}
      {...props}
    />
  );
}

export { Calendar };
