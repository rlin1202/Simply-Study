"use client";

import { cn } from "cn";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";

import { isComposing } from "@/lib/is-composing";

import { Button } from "./button";
import { Input } from "./input";
import { Label } from "./label";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { menuItem } from "./styles";

export type SearchSelectGroup = {
  label: string;
  /** `keywords` finds an option by words that its label leaves out. */
  options: { value: string; label: string; keywords?: string }[];
};

/** Lower case without accents, so "sao" finds "São". */
const simplify = (text: string) =>
  text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * A select for long lists, with a search field in it. The keyboard focus stays in that field:
 * `aria-activedescendant` tells a screen reader which option the arrow keys are on.
 */
export function SearchSelect({
  id,
  label,
  value,
  valueLabel,
  groups,
  searchLabel,
  labelClassName,
  onChange,
  ...describedBy
}: {
  /** The id of the button that opens the list. */
  id: string;
  label: string;
  value: string;
  valueLabel: string;
  groups: SearchSelectGroup[];
  /** Such as "Search timezones". */
  searchLabel: string;
  labelClassName?: string;
  onChange: (value: string) => void;
  "aria-describedby"?: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  // Next.js keeps a page that you leave, so an open list would still be there on return.
  useLayoutEffect(() => () => setIsOpen(false), []);

  return (
    <>
      <Label id={`${id}-label`} htmlFor={id} className={labelClassName}>
        {label}
      </Label>
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            variant="outline"
            className="w-full justify-between px-3 font-normal"
            // Reads as "Your timezone, New York".
            aria-labelledby={`${id}-label ${id}`}
            {...describedBy}
          >
            <span className="truncate">{valueLabel}</span>
            <ChevronDownIcon aria-hidden className="text-muted-foreground" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          aria-label={label}
          // Beside a label on a phone, the button alone is too narrow for a list.
          className="flex w-(--radix-popover-trigger-width) min-w-72 flex-col gap-2 overflow-hidden"
        >
          <SearchList
            groups={groups}
            value={value}
            label={label}
            searchLabel={searchLabel}
            onChoose={(next) => {
              setIsOpen(false);
              if (next !== value) onChange(next);
            }}
          />
        </PopoverContent>
      </Popover>
    </>
  );
}

function SearchList({
  groups,
  value,
  label,
  searchLabel,
  onChoose,
}: {
  groups: SearchSelectGroup[];
  value: string;
  label: string;
  searchLabel: string;
  onChoose: (value: string) => void;
}) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<string | undefined>(value);

  const words = simplify(query).split(/\s+/).filter(Boolean);
  const found = groups
    .map(({ label: group, options }) => ({
      label: group,
      options: options.filter((option) => {
        const text = simplify(`${option.label} ${option.keywords ?? ""}`);
        return words.every((word) => text.includes(word));
      }),
    }))
    .filter(({ options }) => options.length > 0);
  const options = found.flatMap((group) => group.options);
  const optionId = (option: string) => `${id}-${option}`;

  // Opens at the chosen option, and follows the arrow keys from there.
  useLayoutEffect(() => {
    const element = active === undefined ? null : document.getElementById(`${id}-${active}`);
    const show = () => element?.scrollIntoView({ block: "nearest" });
    show();
    // The list gets its width only after it is on the page, and long labels then take more lines.
    const observer = new ResizeObserver(show);
    if (list.current) observer.observe(list.current);
    return () => observer.disconnect();
  }, [id, active]);

  function search(next: string) {
    setQuery(next);
    // Undefined means the first one found. Without a search, that is the chosen one again.
    setActive(next.trim() === "" ? value : undefined);
    list.current?.scrollTo?.({ top: 0 });
  }

  const at = Math.max(0, options.findIndex((option) => option.value === active));
  const current = options.at(at);

  function onKeyDown(event: React.KeyboardEvent) {
    // Enter and the arrow keys belong to the input method while it is composing a character.
    if (isComposing(event)) return;
    if (event.key === "ArrowDown") setActive(options[Math.min(at + 1, options.length - 1)]?.value);
    else if (event.key === "ArrowUp") setActive(options[Math.max(at - 1, 0)]?.value);
    else if (event.key === "Enter") {
      if (current) onChoose(current.value);
    } else return;
    event.preventDefault();
  }

  return (
    <>
      <Input
        role="combobox"
        aria-label={searchLabel}
        aria-expanded
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={current && optionId(current.value)}
        placeholder="Search"
        autoComplete="off"
        spellCheck={false}
        value={query}
        onChange={(event) => search(event.target.value)}
        onKeyDown={onKeyDown}
        className="shrink-0"
      />
      <div
        ref={list}
        id={`${id}-list`}
        role="listbox"
        aria-label={label}
        tabIndex={-1}
        className="max-h-80 min-h-0 overflow-y-auto"
      >
        {found.map((group) => (
          <div key={group.label} role="group" aria-label={group.label}>
            <div aria-hidden className="px-2 py-1.5 text-xs font-medium text-muted-foreground">
              {group.label}
            </div>
            {group.options.map((option) => (
              <div
                key={option.value}
                id={optionId(option.value)}
                role="option"
                aria-selected={option.value === value}
                // Keeps the focus in the search field.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onChoose(option.value)}
                className={cn(
                  menuItem,
                  // Room between labels, or one that takes several lines runs into the next.
                  "py-2 pr-8 leading-snug wrap-anywhere hover:bg-accent hover:text-accent-foreground",
                  option === current &&
                    "bg-accent text-accent-foreground forced-colors:outline-2 forced-colors:-outline-offset-2",
                )}
              >
                <span dir="auto">{option.label}</span>
                {option.value === value && <CheckIcon aria-hidden className="absolute right-2" />}
              </div>
            ))}
          </div>
        ))}
      </div>
      {/* Always present, because screen readers ignore the first text of a new live region. */}
      <p role="status" className="px-2 text-sm text-muted-foreground empty:sr-only">
        {options.length === 0 && "Nothing found."}
      </p>
    </>
  );
}
