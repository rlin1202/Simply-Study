"use client";

import { cn } from "cn";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { TagBadge } from "@/components/tag-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { expandHex, type Hex, hexToHsv, type Hsv, hsvToHex, isHex } from "@/lib/tasks/color";
import {
  isTagColor,
  TAG_COLOR_HEX,
  TAG_COLOR_NAMES,
  TAG_COLORS,
  type TagColor,
} from "@/lib/tasks/tag-colors";

/** Like the badge that each one gives: a soft fill with a strong edge. */
const SWATCHES: Record<TagColor, string> = {
  neutral: "border-muted-foreground bg-secondary text-secondary-foreground",
  info: "border-status-info bg-status-info-bg text-status-info",
  success: "border-status-success bg-status-success-bg text-status-success",
  warning: "border-status-warning bg-status-warning-bg text-status-warning",
  danger: "border-status-danger bg-status-danger-bg text-status-danger",
};

const toHex = (color: TagColor | Hex): Hex => (isHex(color) ? color : TAG_COLOR_HEX[color]);

/** Where the keyboard goes when the form can't use the code. */
export const focusHexField = (id: string) => document.getElementById(`${id}-hex`)?.focus();

/**
 * A button that shows the color, and below it the picker. Put it in a flex row that wraps.
 *
 * `value` is the text as typed, so it can be an unfinished code. Check it with `isTagColor` before
 * saving. Because the form has it, a wrong code can't be saved as some other color without a word.
 */
export function TagColorField({
  id,
  value,
  onChange,
  tagName,
  disabled = false,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  /** For the example, which shows how readable the name is. */
  tagName: string;
  /** While saving, when a change would be lost. The fields keep the focus and ignore changes. */
  disabled?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  // What the picker shows while a code is unfinished.
  const [lastColor, setLastColor] = useState<TagColor | Hex>(
    isTagColor(value) ? value : "neutral",
  );
  const color = isTagColor(value) ? value : lastColor;

  function change(next: string) {
    if (disabled) return;
    if (isTagColor(next)) setLastColor(next);
    onChange(next);
  }

  return (
    <>
      <div className="flex w-36 flex-col gap-2">
        <Label id={`${id}-label`}>Color</Label>
        <Button
          type="button"
          id={id}
          variant="outline"
          className="justify-start px-3 font-normal tabular-nums"
          aria-expanded={isOpen}
          aria-controls={isOpen ? `${id}-picker` : undefined}
          // Reads as "Color, Blue".
          aria-labelledby={`${id}-label ${id}`}
          onClick={() => {
            // The unfinished code disappears with the picker, so it must not stay behind in the form.
            if (isOpen && color !== value) change(color);
            setIsOpen(!isOpen);
          }}
        >
          <span
            aria-hidden
            className={cn(
              "size-4 shrink-0 rounded-full border forced-color-adjust-none",
              isHex(color) ? "border-foreground/20" : SWATCHES[color],
            )}
            style={isHex(color) ? { backgroundColor: color } : undefined}
          />
          {isHex(color) ? color : TAG_COLOR_NAMES[color]}
          <ChevronDownIcon aria-hidden className="ml-auto text-muted-foreground" />
        </Button>
      </div>
      {isOpen && (
        <Picker
          id={id}
          value={value}
          color={color}
          onChange={change}
          tagName={tagName}
          disabled={disabled}
        />
      )}
    </>
  );
}

function Picker({
  id,
  value,
  color,
  onChange,
  tagName,
  disabled,
}: {
  id: string;
  value: string;
  color: TagColor | Hex;
  onChange: (value: string) => void;
  tagName: string;
  disabled: boolean;
}) {
  const hex = toHex(color).toLowerCase() as Hex;
  /*
   * The position in the square and on the slider. It can't come from the hex alone: every gray has
   * the same hue, so the slider would jump to red as soon as the square reaches an edge. The hex
   * wins when it changes in another way, such as typing.
   */
  const [position, setPosition] = useState<Hsv>(() => hexToHsv(hex));
  const hsv = hsvToHex(position) === hex ? position : hexToHsv(hex);
  const [hasLeftCode, setHasLeftCode] = useState(false);
  const hasProblem = hasLeftCode && !isTagColor(value);
  const picker = useRef<HTMLDivElement>(null);
  // At the end of a long form, it can open out of view.
  useEffect(() => {
    // Keep the braces: newer browsers return a promise, which React would take for a cleanup.
    picker.current?.scrollIntoView?.({ block: "nearest" });
  }, []);

  function move(change: Partial<Hsv>) {
    if (disabled) return;
    const next = { ...hsv, ...change };
    setPosition(next);
    onChange(hsvToHex(next));
  }

  function finishCode() {
    const full = expandHex(value);
    if (full !== value) onChange(full);
    setHasLeftCode(true);
  }

  return (
    <div
      id={`${id}-picker`}
      role="group"
      aria-labelledby={`${id}-label`}
      ref={picker}
      onKeyDown={(event) => {
        // Enter in any of these fields would send the form around it.
        if (event.key !== "Enter") return;
        event.preventDefault();
        finishCode();
      }}
      className="flex max-w-xs min-w-0 basis-full scroll-m-4 flex-col gap-3"
    >
      <fieldset className="flex justify-between">
        <legend className="sr-only">Quick picks</legend>
        {TAG_COLORS.map((name) => (
          <label
            key={name}
            className="relative flex size-8 items-center justify-center rounded-full has-focus-visible:outline-2 has-focus-visible:outline-ring touch:size-11"
          >
            <input
              type="radio"
              name={`${id}-quick`}
              aria-label={TAG_COLOR_NAMES[name]}
              checked={value === name}
              aria-disabled={disabled}
              onChange={() => onChange(name)}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
            <span
              aria-hidden
              className={cn(
                "flex size-7 items-center justify-center rounded-full border-2 forced-color-adjust-none",
                SWATCHES[name],
              )}
            >
              {value === name && <CheckIcon className="size-4" />}
            </span>
          </label>
        ))}
      </fieldset>
      <Square hsv={hsv} onMove={move} disabled={disabled} />
      <input
        type="range"
        aria-label="Hue"
        aria-valuetext={`${Math.round(hsv.hue)} degrees`}
        min={0}
        max={360}
        value={Math.round(hsv.hue)}
        aria-disabled={disabled}
        onChange={(event) => move({ hue: event.target.valueAsNumber })}
        className="hue-slider touch:h-11"
        style={{ color: hsvToHex({ hue: hsv.hue, saturation: 100, value: 100 }) }}
      />
      <div className="flex items-end gap-3">
        <div className="flex w-32 shrink-0 flex-col gap-2">
          <Label htmlFor={`${id}-hex`}>Hex code</Label>
          <Input
            id={`${id}-hex`}
            value={isTagColor(value) ? toHex(value) : value}
            onChange={(event) => {
              // With or without the "#", as it was copied.
              onChange(`#${event.target.value.replace(/[\s#]/g, "")}`);
              setHasLeftCode(false);
            }}
            onBlur={finishCode}
            readOnly={disabled}
            maxLength={20}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={hasProblem}
            aria-describedby={hasProblem ? `${id}-hex-error` : undefined}
            className="tabular-nums"
          />
        </div>
        <div className="flex min-w-0 flex-1 items-center self-end pb-2 touch:min-h-11 touch:pb-0">
          <span className="sr-only">Example:</span>
          <TagBadge tag={{ name: tagName.trim() || "Your tag", colorToken: color }} />
        </div>
      </div>
      {hasProblem && (
        <p id={`${id}-hex-error`} role="alert" className="text-sm text-status-danger">
          Use 6 digits or letters from A to F, such as #7c3aed
        </p>
      )}
    </div>
  );
}

const clamp = (percent: number) => Math.max(0, Math.min(100, percent));

/** Arrow keys move in both directions, whichever of the two sliders has the focus. */
const ARROWS: Record<string, { axis: "saturation" | "value"; by: number }> = {
  ArrowLeft: { axis: "saturation", by: -1 },
  ArrowRight: { axis: "saturation", by: 1 },
  ArrowDown: { axis: "value", by: -1 },
  ArrowUp: { axis: "value", by: 1 },
};

/**
 * The square: more color to the right, brighter to the top. No ARIA role covers two directions at
 * once, so screen readers get two ordinary sliders that lie invisibly over it.
 */
function Square({
  hsv,
  onMove,
  disabled,
}: {
  hsv: Hsv;
  onMove: (change: Partial<Hsv>) => void;
  disabled: boolean;
}) {
  const sliders = {
    saturation: useRef<HTMLInputElement>(null),
    value: useRef<HTMLInputElement>(null),
  };

  function moveTo(event: React.PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    onMove({
      saturation: clamp(((event.clientX - box.left) / box.width) * 100),
      value: clamp(100 - ((event.clientY - box.top) / box.height) * 100),
    });
  }

  return (
    <div
      data-color-square
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        // Keeps text from being selected. It also keeps the focus where it was, so move it here.
        event.preventDefault();
        sliders.saturation.current?.focus({ preventScroll: true });
        // The pointer may leave the square while dragging.
        event.currentTarget.setPointerCapture(event.pointerId);
        moveTo(event);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) moveTo(event);
      }}
      onKeyDown={(event) => {
        const arrow = ARROWS[event.key];
        if (!arrow) return;
        event.preventDefault();
        const step = arrow.by * (event.shiftKey ? 10 : 1);
        onMove({ [arrow.axis]: clamp(hsv[arrow.axis] + step) });
        // Screen readers read the slider that has the focus.
        sliders[arrow.axis].current?.focus();
      }}
      className="relative h-36 forced-color-adjust-none cursor-crosshair touch-none rounded-md border border-input bg-(image:--picker-shades) has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
      style={{ backgroundColor: hsvToHex({ hue: hsv.hue, saturation: 100, value: 100 }) }}
    >
      {(["saturation", "value"] as const).map((axis) => (
        <input
          key={axis}
          ref={sliders[axis]}
          type="range"
          aria-label={axis === "saturation" ? "Saturation" : "Brightness"}
          aria-valuetext={`${Math.round(hsv[axis])}%`}
          min={0}
          max={100}
          value={Math.round(hsv[axis])}
          aria-disabled={disabled}
          onChange={(event) => onMove({ [axis]: event.target.valueAsNumber })}
          className="pointer-events-none absolute inset-0 size-full opacity-0"
        />
      ))}
      <span
        aria-hidden
        className="pointer-events-none absolute size-5 -translate-1/2 rounded-full border-2 border-tag-ink-light outline outline-tag-ink-dark"
        style={{
          left: `${hsv.saturation}%`,
          top: `${100 - hsv.value}%`,
          backgroundColor: hsvToHex(hsv),
        }}
      />
    </div>
  );
}
