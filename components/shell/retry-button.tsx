"use client";

import { Button } from "@/components/ui/button";

import { expectNewPage } from "./page-focus";

/** For an error screen. The button goes away once it worked, and the page then gets the focus. */
export function RetryButton({
  retry,
  ...props
}: { retry: () => void } & Pick<React.ComponentProps<typeof Button>, "variant" | "className">) {
  return (
    <Button
      onClick={(event) => {
        // On most pages the frame stays and only its content is replaced.
        event.currentTarget.closest("main")?.focus({ preventScroll: true });
        expectNewPage();
        retry();
      }}
      {...props}
    >
      Try again
    </Button>
  );
}
