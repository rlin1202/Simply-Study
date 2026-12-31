// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { keepTranslatedPagesWorking } from "@/lib/translated-page";

/**
 * These change a page the way each browser does. They only use functions that lib/translated-page.ts
 * doesn't wrap, because a translator runs apart from the page's code.
 */
const translate = (text: string) => `<${text}>`;
const pieces = (element: Element) =>
  [...element.childNodes].filter((node): node is Text => node instanceof Text);

const translators = {
  /** Joins pieces of text that touch and puts each one in two <font> elements. */
  Chrome(element: Element) {
    element.normalize();
    for (const text of pieces(element)) {
      const outer = document.createElement("font");
      const inner = document.createElement("font");
      inner.append(translate(text.data));
      outer.append(inner);
      text.replaceWith(outer);
    }
  },
  /** Takes everything out and puts it back. The first piece holds the text of all that touch. */
  Firefox(element: Element) {
    const children = [...element.childNodes];
    element.replaceChildren();
    let last: Text | null = null;
    for (const child of children) {
      if (!(child instanceof Text)) {
        element.append(child);
        last = null;
      } else if (last) last.data += child.data;
      else {
        element.append(child);
        last = child;
      }
    }
    for (const text of pieces(element)) text.data = translate(text.data);
  },
  /** Takes everything out and puts new pieces of text in. */
  Safari(element: Element) {
    const children = [...element.childNodes];
    children.forEach((child) => child.remove());
    element.append(
      ...children.map((child) => (child instanceof Text ? translate(child.data) : child)),
    );
  },
};

let stop: () => void;
beforeAll(() => {
  stop = keepTranslatedPagesWorking();
});
afterAll(() => stop());
afterEach(cleanup);

/** The browser reports changes to a page after the code that made them. */
const reported = () => new Promise((resolve) => setTimeout(resolve));

function Session({ isPaused = false, minutes = 25, isSaving = false, task = "Essay" }) {
  return (
    <button>
      {isSaving && <svg />}
      {isPaused ? "Resume" : "Pause"}, {minutes} minutes
      <b>
        {task} {isPaused && "(paused)"}
      </b>
    </button>
  );
}

const button = () => screen.getByRole("button");

for (const [browser, translatePage] of Object.entries(translators)) {
  const translateSession = async () => {
    translatePage(button());
    translatePage(button().querySelector("b")!);
    await reported();
  };

  it(`${browser}: adds, changes and removes on a translated page`, async () => {
    const { rerender, unmount } = render(<Session />);
    await reported();
    const bold = button().querySelector("b");
    await translateSession();
    expect(button().textContent).toContain("<");

    rerender(<Session isSaving />);
    expect(button().firstElementChild?.tagName).toBe("svg");
    expect(button().textContent).toBe("Pause, 25 minutesEssay ");

    // It is translated again, and React changes the text this time.
    await reported();
    await translateSession();
    rerender(<Session isSaving minutes={24} isPaused />);
    expect(button().textContent).toContain("Resume, 24 minutes");
    expect(button().textContent).toContain("(paused)");

    await reported();
    await translateSession();
    rerender(<Session />);
    expect(button().textContent).toBe("Pause, 25 minutesEssay ");
    // The element is still the one React made, so what the student did in it stays.
    expect(button().querySelector("b")).toBe(bold);

    await translateSession();
    unmount();
    expect(document.querySelector("button")).toBeNull();
  });
}

it("doesn't take React's change for a translation when both come before the report", async () => {
  const { rerender } = render(<Session />);
  await reported();
  // The browser has planned its report of the first change when React makes the second.
  translators.Chrome(button());
  rerender(<Session isPaused minutes={24} />);
  await reported();

  rerender(<Session isPaused isSaving minutes={23} />);
  expect(button().firstElementChild?.tagName).toBe("svg");
  expect(button().textContent).toBe("Resume, 23 minutesEssay (paused)");
});

it("keeps the focus and what is typed when the text beside it changes", async () => {
  const Field = ({ left }: { left: number }) => (
    <label>
      Title, {left} left
      <input />
    </label>
  );
  const { rerender } = render(<Field left={3} />);
  await reported();
  const input = screen.getByRole("textbox");
  input.focus();
  const onBlur = vi.fn();
  input.addEventListener("blur", onBlur);
  translators.Chrome(input.parentElement!);
  await reported();

  rerender(<Field left={2} />);

  expect(input.parentElement?.textContent).toBe("Title, 2 left");
  expect(document.activeElement).toBe(input);
  expect(onBlur).not.toHaveBeenCalled();
});

it("leaves alone what something else has added", async () => {
  const { rerender } = render(<Session />);
  await reported();
  translators.Chrome(button());
  await reported();
  const extension = document.createElement("i");
  button().append(extension);
  await reported();

  rerender(<Session minutes={1} />);

  expect(extension.parentElement).toBe(button());
});

it("leaves alone what an extension adds while it changes a style", async () => {
  const [style, second, panel] = ["style", "style", "div"].map((tag) => document.createElement(tag));
  style.append("a {}");
  document.head.append(style);
  await reported();
  style.replaceChildren("b {}");
  document.head.append(second);
  document.body.append(panel);
  await reported();

  // As Next.js and Radix do.
  document.head.appendChild(document.createElement("link"));
  document.body.appendChild(document.createElement("p"));

  expect(style.textContent).toBe("b {}");
  expect(second.isConnected).toBe(true);
  expect(panel.isConnected).toBe(true);
});

it.each(["contenteditable", "textarea"])("takes no change in a %s for a translation", async (kind) => {
  const field = document.createElement(kind === "textarea" ? "textarea" : "div");
  if (kind !== "textarea") field.setAttribute("contenteditable", "true");
  field.append("a");
  document.body.append(field);
  await reported();
  field.replaceChildren("ab");
  await reported();

  field.appendChild(document.createTextNode("c"));

  expect(field.textContent).toBe("abc");
});

it("doesn't bring an old text back after React wrote into the translator's piece", async () => {
  const Reminder = ({ title = "", byEmail = false }) => (
    <p>
      {byEmail && <svg />} <b>{title}</b>
    </p>
  );
  const { container, rerender } = render(<Reminder title="Old" />);
  await reported();
  const paragraph = container.querySelector("p")!;
  translators.Safari(paragraph);
  translators.Safari(paragraph.querySelector("b")!);
  await reported();

  rerender(<Reminder title="New" />);
  await reported();
  rerender(<Reminder title="New" byEmail />);

  expect(paragraph.querySelector("b")?.textContent).toBe("New");
});

it("knows a translator that only empties the old text", async () => {
  const { container, rerender } = render(<p>Left: {1}</p>);
  await reported();
  const paragraph = container.querySelector("p")!;
  const translation = document.createElement("font");
  translation.append("剩余：1");
  const old = pieces(paragraph);
  paragraph.append(translation);
  for (const text of old) text.data = "";
  await reported();

  rerender(<p>Left: {2}</p>);

  expect(paragraph.textContent).toBe("Left: 2");
});

it("takes back a second translation too", async () => {
  const { rerender } = render(<Session />);
  await reported();
  translators.Chrome(button());
  await reported();
  const other = document.createElement("font");
  other.append("[Pause, 25 Minuten]");
  button().querySelector("font")!.replaceWith(other);
  await reported();

  rerender(<Session minutes={24} />);

  expect(button().textContent).toBe("Pause, 24 minutesEssay ");
});

it("works with a translator that answers at once", async () => {
  const { rerender } = render(<Session />);
  await reported();
  const watcher = new MutationObserver(() => {
    if (!button().textContent?.includes("<")) translators.Chrome(button());
    watcher.takeRecords();
  });
  watcher.observe(button(), { subtree: true, childList: true, characterData: true, attributes: true });
  // The browser has planned its report when React makes its change.
  button().title = "Changed";
  rerender(<Session minutes={24} />);
  await reported();
  expect(button().textContent).toContain("<Pause, 24 minutes>");

  rerender(<Session minutes={23} isSaving />);
  watcher.disconnect();

  expect(button().textContent).toBe("Pause, 23 minutesEssay ");
});

it("still fails for a mistake in the page's own code", () => {
  const [parent, stranger] = [document.createElement("p"), document.createElement("p")];
  expect(() => parent.removeChild(stranger)).toThrow();
  expect(() => parent.insertBefore(document.createElement("p"), stranger)).toThrow();
});
