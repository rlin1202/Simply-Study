// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { TagColorField } from "@/components/tag-color-field";

afterEach(cleanup);

const slider = (name: string) => screen.getByRole<HTMLInputElement>("slider", { name });
const code = () => screen.getByLabelText<HTMLInputElement>("Hex code");
const trigger = () => screen.getByRole("button", { name: /^Color/ });

/** The field in a form, as on both screens. Returns the values that the form was given. */
async function open(initial: string, disabled = false) {
  const values: string[] = [];
  const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
  function Form() {
    const [value, setValue] = useState(initial);
    return (
      <form onSubmit={onSubmit}>
        <TagColorField
          id="color"
          value={value}
          tagName="Math"
          disabled={disabled}
          onChange={(next) => {
            values.push(next);
            setValue(next);
          }}
        />
        <button>Save</button>
      </form>
    );
  }
  render(<Form />);
  const user = userEvent.setup();
  await user.click(trigger());
  return { user, values, onSubmit };
}

it("shows one color in the square, the slider and the code", async () => {
  await open("#408080");

  expect(trigger().textContent).toBe("#408080");
  expect([slider("Saturation").value, slider("Brightness").value]).toEqual(["50", "50"]);
  expect(slider("Hue").value).toBe("180");
  expect(code().value).toBe("#408080");
});

it("starts a named color at its own place and can go back to a name", async () => {
  const { user, values } = await open("info");
  expect(code().value).toBe("#0969da");
  expect(screen.getByRole<HTMLInputElement>("radio", { name: "Blue" }).checked).toBe(true);

  await user.click(screen.getByRole("radio", { name: "Red" }));
  expect(values).toEqual(["danger"]);
  expect(code().value).toBe("#a62a12");
});

it("keeps the focus and ignores every change while it is being saved", async () => {
  const { user, values } = await open("#408080", true);
  await user.click(screen.getByRole("radio", { name: "Red" }));
  expect(document.activeElement).toBe(screen.getByRole("radio", { name: "Red" }));
  fireEvent.change(slider("Hue"), { target: { value: "10" } });
  slider("Saturation").focus();
  await user.keyboard("{ArrowRight}");
  await user.type(code(), "1");

  expect(values).toEqual([]);
  expect([code().value, slider("Hue").value, slider("Saturation").value]).toEqual(["#408080", "180", "50"]);
});

it("reads a pasted code with or without the #, in any letter case", async () => {
  const { user, values } = await open("info");

  await user.clear(code());
  await user.paste(" FF0000 ");
  expect(values.at(-1)).toBe("#FF0000");
  expect(slider("Hue").value).toBe("0");
  expect(slider("Saturation").value).toBe("100");
});

it("expands a short code when the field is left", async () => {
  const { user, values } = await open("info");

  await user.clear(code());
  await user.type(code(), "0f0");
  expect(values.at(-1)).toBe("#0f0");
  await user.tab();
  expect(values.at(-1)).toBe("#00ff00");
  expect(screen.queryByRole("alert")).toBeNull();
});

it("explains an unfinished code, keeps it, and doesn't send the form on Enter", async () => {
  const { user, values, onSubmit } = await open("#408080");

  await user.type(code(), "{Backspace}");
  expect(screen.queryByRole("alert")).toBeNull();
  await user.type(code(), "{Enter}");

  expect(screen.getByRole("alert").textContent).toContain("Use 6 digits");
  expect(code().value).toBe("#40808");
  expect(trigger().textContent).toBe("#408080");
  expect(onSubmit).not.toHaveBeenCalled();

  // Closing hides the code, so the form gets back the color that the button shows.
  await user.click(trigger());
  expect(values.at(-1)).toBe("#408080");
});

it("moves in both directions with the arrow keys from either slider", async () => {
  const { user } = await open("#408080");

  slider("Saturation").focus();
  await user.keyboard("{ArrowRight}{Shift>}{ArrowUp}{/Shift}");
  expect(slider("Saturation").value).toBe("51");
  expect(slider("Brightness").value).toBe("60");
  expect(document.activeElement).toBe(slider("Brightness"));
});

it("remembers the hue while the color is gray or black", async () => {
  const { user, values } = await open("#408080");

  slider("Saturation").focus();
  await user.keyboard("{Shift>}{ArrowLeft>6/}{/Shift}");
  expect(values.at(-1)).toBe("#808080");
  expect(slider("Hue").value).toBe("180");

  await user.keyboard("{Shift>}{ArrowRight>5/}{/Shift}");
  expect(values.at(-1)).toBe("#408080");

  // On black no hue shows either, but the slider must still move.
  await user.keyboard("{Shift>}{ArrowDown>6/}{/Shift}");
  fireEvent.change(slider("Hue"), { target: { value: "300" } });
  expect(slider("Hue").value).toBe("300");
});
