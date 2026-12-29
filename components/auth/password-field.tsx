"use client";

import { EyeIcon, EyeOffIcon } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { Button } from "@/components/ui/button";

import { Field } from "./form-parts";

/** A password with a button that shows it. It starts hidden, and hides again when it is sent. */
export function PasswordField(
  props: Omit<React.ComponentProps<typeof Field>, "action" | "className" | "ref" | "type">,
) {
  const input = useRef<HTMLInputElement>(null);
  const [isShown, setIsShown] = useState(false);

  useLayoutEffect(() => {
    const form = input.current?.form;
    // Browsers may keep what was sent from a text field and suggest it later to anyone.
    // This runs before the form's own handler, and flushSync changes the field right away.
    const hide = () => flushSync(() => setIsShown(false));
    form?.addEventListener("submit", hide);
    return () => {
      form?.removeEventListener("submit", hide);
      // Next.js keeps a page that was left, with its state. Coming back must not show it.
      setIsShown(false);
    };
  }, []);

  const Icon = isShown ? EyeOffIcon : EyeIcon;
  return (
    <Field
      // Some browsers send the text of ordinary fields away to check its spelling.
      spellCheck={false}
      autoCapitalize="none"
      autoCorrect="off"
      {...props}
      ref={input}
      type={isShown ? "text" : "password"}
      // Edge adds a button of its own.
      className="pr-10 max-md:pr-12 [&::-ms-reveal]:hidden"
      action={
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="absolute inset-y-0 right-0 text-muted-foreground hover:bg-transparent hover:text-foreground"
          aria-label={isShown ? "Hide password" : "Show password"}
          onClick={() => setIsShown(!isShown)}
        >
          <Icon aria-hidden />
        </Button>
      }
    />
  );
}
