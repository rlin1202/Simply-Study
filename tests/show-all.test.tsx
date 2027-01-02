// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { useShowAll } from "@/lib/hooks/use-show-all";

afterEach(cleanup);

it("moves the focus once after the press, and not again when Next.js shows the page a second time", () => {
  const focus = vi.fn();
  let showAll = () => {};
  function List() {
    const [showsAll, show] = useShowAll(focus);
    showAll = show;
    return showsAll ? "all" : "some";
  }
  const page = (mode: "visible" | "hidden") => <Activity mode={mode}><List /></Activity>;
  const { rerender, container } = render(page("visible"));
  expect(focus).not.toHaveBeenCalled();
  act(showAll);
  expect(container.textContent).toBe("all");
  expect(focus).toHaveBeenCalledOnce();
  rerender(page("hidden"));
  rerender(page("visible"));
  expect(container.textContent).toBe("all");
  expect(focus).toHaveBeenCalledOnce();
});
