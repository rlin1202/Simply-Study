"use client";

import { LoaderCircleIcon } from "lucide-react";
import { useId, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Tag } from "@/db/queries/tasks";
import { LIMITS } from "@/lib/tasks/limits";
import { TAG_COLORS, toTagColor, type TagColor } from "@/lib/tasks/tag-colors";

import { createTagAction } from "./actions";

const COLOR_LABELS: Record<TagColor, string> = {
  neutral: "Gray",
  info: "Blue",
  success: "Green",
  warning: "Yellow",
  danger: "Red",
};

export function TagsField({
  tags,
  selected,
  onChange,
  isAdding,
  startAdding,
}: {
  tags: Tag[];
  selected: string[];
  onChange: React.Dispatch<React.SetStateAction<string[]>>;
  /** From useTransition in the form, which must not save while a new tag is on its way. */
  isAdding: boolean;
  startAdding: React.TransitionStartFunction;
}) {
  const id = useId();
  const [name, setName] = useState("");
  const [color, setColor] = useState<TagColor>("neutral");
  const [error, setError] = useState<string | null>(null);

  function add() {
    setError(null);
    startAdding(async () => {
      try {
        const result = await createTagAction({ name, colorToken: color });
        if (!result.ok) return setError(result.error);
        // The new tag itself arrives in `tags`, because the action refreshes the page.
        // The selection may have changed while waiting, so add to the current one.
        onChange((current) => [...current, result.data.id]);
        setName("");
      } catch {
        setError("That tag didn't save. Check your connection and try again.");
      }
    });
  }

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">Tags</legend>
      {tags.length > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-2">
          {tags.map((tag) => (
            <li key={tag.id} className="flex max-w-full items-center gap-2 max-md:min-h-11">
              <Checkbox
                id={`${id}-${tag.id}`}
                checked={selected.includes(tag.id)}
                onCheckedChange={(checked) =>
                  onChange(
                    checked === true
                      ? [...selected, tag.id]
                      : selected.filter((tagId) => tagId !== tag.id),
                  )
                }
              />
              <Label htmlFor={`${id}-${tag.id}`} className="min-w-0">
                <Badge variant={toTagColor(tag.colorToken)}>
                  <span className="truncate">{tag.name}</span>
                </Badge>
              </Label>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex min-w-32 flex-1 flex-col gap-2">
          <Label htmlFor={`${id}-name`}>New tag</Label>
          <Input
            id={`${id}-name`}
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              // Enter would submit the whole form.
              if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
              event.preventDefault();
              if (name.trim() !== "" && !isAdding) add();
            }}
            maxLength={LIMITS.tagName}
            autoComplete="off"
            aria-invalid={error !== null}
            aria-describedby={error ? `${id}-error` : undefined}
          />
        </div>
        <div className="flex w-28 flex-col gap-2">
          <Label htmlFor={`${id}-color`}>Color</Label>
          <Select value={color} onValueChange={(value) => setColor(value as TagColor)}>
            <SelectTrigger id={`${id}-color`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TAG_COLORS.map((value) => (
                <SelectItem key={value} value={value}>
                  {COLOR_LABELS[value]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={name.trim() === "" || isAdding}
          aria-busy={isAdding}
          onClick={add}
        >
          {isAdding && <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />}
          Add tag
        </Button>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-status-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
