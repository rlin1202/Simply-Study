"use client";

import { PlusIcon, XIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import type { ChecklistItem } from "@/db/queries/tasks";
import { isComposing } from "@/lib/is-composing";
import { LIMITS } from "@/lib/tasks/limits";

/** `key` only tells React which row is which. It is never saved. */
export type ChecklistDraft = ChecklistItem & { key: string };

const newDraft = (item: ChecklistItem): ChecklistDraft => ({ ...item, key: crypto.randomUUID() });
export const toDrafts = (items: ChecklistItem[]): ChecklistDraft[] => items.map(newDraft);

export function ChecklistField({
  items,
  onChange,
}: {
  items: ChecklistDraft[];
  onChange: (items: ChecklistDraft[]) => void;
}) {
  const list = useRef<HTMLUListElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const shouldFocusLast = useRef(false);

  useEffect(() => {
    if (!shouldFocusLast.current) return;
    shouldFocusLast.current = false;
    list.current?.querySelector<HTMLInputElement>("li:last-child input:not([type=checkbox])")?.focus();
  }, [items.length]);

  const update = (key: string, change: Partial<ChecklistItem>) =>
    onChange(items.map((item) => (item.key === key ? { ...item, ...change } : item)));

  function add() {
    if (items.length >= LIMITS.checklistItems) return;
    shouldFocusLast.current = true;
    onChange([...items, newDraft({ title: "", isCompleted: false })]);
  }

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">Checklist</legend>
      {items.length > 0 && (
        <ul ref={list} className="flex flex-col gap-2">
          {items.map((item, index) => (
            <li key={item.key} className="flex items-center gap-2 touch:pl-3">
              <Checkbox
                checked={item.isCompleted}
                onCheckedChange={(checked) => update(item.key, { isCompleted: checked === true })}
                aria-label={`Step ${index + 1} done`}
              />
              <Input
                value={item.title}
                onChange={(event) => update(item.key, { title: event.target.value })}
                onKeyDown={(event) => {
                  // Enter would submit the form. Here it starts the next step.
                  if (event.key !== "Enter" || isComposing(event)) return;
                  event.preventDefault();
                  add();
                }}
                aria-label={`Step ${index + 1}`}
                maxLength={LIMITS.title}
                className="touch:ml-3"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove step ${index + 1}`}
                onClick={() => {
                  onChange(items.filter(({ key }) => key !== item.key));
                  addButton.current?.focus();
                }}
              >
                <XIcon aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button
        ref={addButton}
        type="button"
        variant="outline"
        className="self-start"
        disabled={items.length >= LIMITS.checklistItems}
        onClick={add}
      >
        <PlusIcon aria-hidden />
        Add step
      </Button>
    </fieldset>
  );
}
