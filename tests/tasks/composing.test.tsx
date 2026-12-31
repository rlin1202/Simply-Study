// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { ChecklistField } from "@/app/(app)/tasks/checklist-field";
import { TagsField } from "@/app/(app)/tasks/tags-field";
import { TitleField } from "@/components/editor/title-field";
import { SearchSelect } from "@/components/ui/search-select";

vi.mock("@/app/(app)/tasks/actions", () => ({ createTagAction: vi.fn() }));
afterEach(cleanup);

/** What Safari sends for the Enter that only accepts a Japanese or Chinese word. */
const acceptWord = (field: HTMLElement) => fireEvent.keyDown(field, { key: "Enter", keyCode: 229, isComposing: false });
const pressEnter = (field: HTMLElement) => fireEvent.keyDown(field, { key: "Enter", keyCode: 13 });

it("doesn't add a step", () => {
  const onChange = vi.fn();
  render(<ChecklistField items={[{ key: "a", title: "すうがく", isCompleted: false }]} onChange={onChange} />);
  const step = screen.getByRole("textbox", { name: "Step 1" });
  acceptWord(step);
  expect(onChange).not.toHaveBeenCalled();
  pressEnter(step);
  expect(onChange).toHaveBeenCalledOnce();
});

it("doesn't create a tag", () => {
  const startAdding = vi.fn();
  render(
    <TagsField
      tags={[]}
      selected={[]}
      onChange={vi.fn()}
      name="すうがく"
      onNameChange={vi.fn()}
      nameError={null}
      isAdding={false}
      startAdding={startAdding}
    />,
  );
  const name = screen.getByLabelText("New tag");
  acceptWord(name);
  expect(startAdding).not.toHaveBeenCalled();
  pressEnter(name);
  expect(startAdding).toHaveBeenCalledOnce();
});

it("doesn't leave the title of a note", () => {
  const onEnter = vi.fn();
  render(<TitleField value="すうがく" onChange={vi.fn()} onEnter={onEnter} />);
  const title = screen.getByLabelText("Title");
  acceptWord(title);
  expect(onEnter).not.toHaveBeenCalled();
  pressEnter(title);
  expect(onEnter).toHaveBeenCalledOnce();
});

it("doesn't choose from a list with a search field", () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = () => {};
  const onChange = vi.fn();
  render(
    <SearchSelect
      id="zone"
      label="Zone"
      value="a"
      valueLabel="A"
      groups={[{ label: "All", options: [{ value: "a", label: "A" }, { value: "b", label: "B" }] }]}
      searchLabel="Search zones"
      onChange={onChange}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /Zone/ }));
  const search = screen.getByRole("combobox", { name: "Search zones" });
  fireEvent.change(search, { target: { value: "b" } });
  acceptWord(search);
  expect(onChange).not.toHaveBeenCalled();
  pressEnter(search);
  expect(onChange).toHaveBeenCalledWith("b");
});
