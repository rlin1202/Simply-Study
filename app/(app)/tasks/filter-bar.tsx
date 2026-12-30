"use client";

import { ListFilterIcon } from "lucide-react";
import { useId, useState } from "react";

import { TagBadge } from "@/components/tag-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Tag } from "@/db/queries/tasks";
import { countChoices, DUE_FILTERS, NO_FILTER, PRIORITIES, type TaskFilter } from "@/lib/tasks/filter";

export const FILTER_ID = "task-filter";

const ANY = "any";

/** Below this height the panel would show only a line or two above or under its button. */
const LOW_WINDOW = 540;

type Side = "right" | "bottom";

/** The button with the choices, and a line that says how many cards the filter leaves. */
export function FilterBar({
  filter,
  onChange,
  tags,
  shown,
  total,
}: {
  filter: TaskFilter;
  onChange: (filter: TaskFilter) => void;
  tags: Tag[];
  shown: number;
  total: number;
}) {
  const choices = countChoices(filter);
  const [side, setSide] = useState<Side>("bottom");
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
      <Popover
        onOpenChange={() => {
          // Beside its button, the panel can use the whole height of a low window.
          setSide(window.innerHeight < LOW_WINDOW ? "right" : "bottom");
        }}
      >
        <PopoverTrigger asChild>
          <Button id={FILTER_ID} variant="outline">
            <ListFilterIcon aria-hidden />
            <span>
              Filter
              {choices > 0 && (
                <>
                  <span aria-hidden> ({choices})</span>
                  <span className="sr-only">, {choices} on</span>
                </>
              )}
            </span>
          </Button>
        </PopoverTrigger>
        <FilterPanel side={side} filter={filter} onChange={onChange} tags={tags} />
      </Popover>
      {/* Always there, because a screen reader only reads changes of a region that it knows. An open
          list hides the rest of the page from it, but not what has aria-live itself. */}
      <p
        role="status"
        aria-live="polite"
        className="text-sm text-muted-foreground tabular-nums empty:sr-only"
      >
        {choices > 0 && `Showing ${shown} of ${total}`}
      </p>
      {choices > 0 && (
        <Button
          variant="ghost"
          onClick={() => {
            // This button is gone in a moment, and the keyboard focus with it.
            document.getElementById(FILTER_ID)?.focus();
            onChange(NO_FILTER);
          }}
        >
          Clear filter
        </Button>
      )}
    </div>
  );
}

function FilterPanel({
  side,
  filter,
  onChange,
  tags,
}: Pick<React.ComponentProps<typeof FilterBar>, "filter" | "onChange" | "tags"> & { side: Side }) {
  const id = useId();
  return (
    <PopoverContent
      side={side}
      align="start"
      aria-label="Filter tasks"
      className="flex w-72 max-w-(--radix-popover-content-available-width) flex-col gap-4"
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-due`}>Due</Label>
        <Select
          value={filter.due ?? ANY}
          onValueChange={(value) =>
            onChange({
              ...filter,
              due: DUE_FILTERS.find((option) => option.value === value)?.value ?? null,
            })
          }
        >
          <SelectTrigger id={`${id}-due`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>Any time</SelectItem>
            {DUE_FILTERS.map(({ value, label }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Choices
        legend="Priority"
        options={PRIORITIES.map(({ value, label }) => ({ value, label }))}
        chosen={filter.priorities}
        onChange={(priorities) => onChange({ ...filter, priorities })}
      />
      {tags.length > 0 && (
        <Choices
          legend="Tags"
          options={tags.map((tag) => ({ value: tag.id, label: <TagBadge tag={tag} /> }))}
          chosen={filter.tagIds}
          onChange={(tagIds) => onChange({ ...filter, tagIds })}
        />
      )}
    </PopoverContent>
  );
}

/** Any of these. Nothing ticked means that it doesn't matter. */
function Choices<T extends string>({
  legend,
  options,
  chosen,
  onChange,
}: {
  legend: string;
  options: { value: T; label: React.ReactNode }[];
  chosen: T[];
  onChange: (chosen: T[]) => void;
}) {
  const id = useId();
  return (
    <fieldset className="flex min-w-0 flex-col">
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <ul className="flex flex-wrap gap-x-4 gap-y-2">
        {options.map(({ value, label }) => (
          <li key={value} className="flex max-w-full items-center gap-2 touch:min-h-11">
            <Checkbox
              id={`${id}-${value}`}
              checked={chosen.includes(value)}
              onCheckedChange={(checked) =>
                onChange(
                  checked === true ? [...chosen, value] : chosen.filter((other) => other !== value),
                )
              }
            />
            <Label htmlFor={`${id}-${value}`} className="min-w-0 font-normal">
              {label}
            </Label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
