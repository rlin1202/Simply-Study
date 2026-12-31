"use client";

import { LoaderCircleIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { TagBadge } from "@/components/tag-badge";
import { focusHexField, TagColorField } from "@/components/tag-color-field";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Tag } from "@/db/queries/tasks";
import { actionError } from "@/lib/action-error";
import { isComposing } from "@/lib/is-composing";
import { LIMITS } from "@/lib/tasks/limits";
import { isTagColor } from "@/lib/tasks/tag-colors";

import { createTagAction } from "./actions";

export function TagsField({
  tags,
  selected,
  onChange,
  name,
  onNameChange: setName,
  nameError,
  isAdding,
  startAdding,
}: {
  tags: Tag[];
  selected: string[];
  onChange: React.Dispatch<React.SetStateAction<string[]>>;
  /** The name of a tag that is not added yet. The form has it, so it can't be forgotten on saving. */
  name: string;
  onNameChange: (name: string) => void;
  /** What the form says about that name. */
  nameError: string | null;
  /** From useTransition in the form, which must not save while a new tag is on its way. */
  isAdding: boolean;
  startAdding: React.TransitionStartFunction;
}) {
  const id = useId();
  const nameInput = useRef<HTMLInputElement>(null);
  const [color, setColor] = useState("neutral");
  const [added, setAdded] = useState("");
  const [addError, setError] = useState<string | null>(null);
  const error = addError ?? nameError;

  useEffect(() => {
    if (nameError) nameInput.current?.focus();
  }, [nameError]);

  function add() {
    // The button stays enabled, because disabling it would drop the keyboard focus.
    if (isAdding) return;
    // The field already says what is wrong.
    if (!isTagColor(color)) return focusHexField(`${id}-color`);
    setError(null);
    setAdded("");
    startAdding(async () => {
      try {
        const result = await createTagAction({ name, colorToken: color });
        if (!result.ok) return setError(result.error);
        // The new tag itself arrives in `tags`, because the action refreshes the page.
        // The selection may have changed while waiting, so add to the current one.
        onChange((current) => [...current, result.data.id]);
        setName("");
        setAdded(`${name.trim()} added and selected`);
        // The button turns off without a name, which would drop the keyboard focus.
        nameInput.current?.focus();
      } catch (reason) {
        setError(actionError(reason, "That tag didn't save. Check your connection and try again."));
      }
    });
  }

  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">Tags</legend>
      <p role="status" className="sr-only">
        {added}
      </p>
      {tags.length > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-2">
          {tags.map((tag) => (
            <li key={tag.id} className="flex max-w-full items-center gap-2 touch:min-h-11">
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
                <TagBadge tag={tag} />
              </Label>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex min-w-32 flex-1 flex-col gap-2">
          <Label htmlFor={`${id}-name`}>New tag</Label>
          <Input
            ref={nameInput}
            id={`${id}-name`}
            value={name}
            onChange={(event) => setName(event.target.value)}
            // What is typed now would be lost when the field is emptied.
            readOnly={isAdding}
            onKeyDown={(event) => {
              // Enter would submit the whole form.
              if (event.key !== "Enter" || isComposing(event)) return;
              event.preventDefault();
              if (name.trim() !== "") add();
            }}
            maxLength={LIMITS.tagName}
            autoComplete="off"
            aria-invalid={error !== null}
            aria-describedby={error ? `${id}-error` : undefined}
          />
        </div>
        <TagColorField
          id={`${id}-color`}
          value={color}
          onChange={setColor}
          tagName={name}
          disabled={isAdding}
        />
        <Button
          type="button"
          variant="outline"
          disabled={name.trim() === ""}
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
