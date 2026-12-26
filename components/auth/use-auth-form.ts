"use client";

import { useRef, useState } from "react";
import type { z } from "zod";

type Errors = Partial<Record<string, string>>;

/**
 * State for one form: checks the fields, shows the first problem of each and ignores a second
 * submit while the first is running. Fields are read from the form itself, so they need no state.
 */
export function useAuthForm<Schema extends z.ZodObject>(
  schema: Schema,
  /** Returns the message to show above the form, errors for single fields, or nothing. */
  onValid: (data: z.infer<Schema>) => Promise<string | Errors | void>,
) {
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Errors>({});

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current) return;
    const form = event.currentTarget;

    const showFieldErrors = (errors: Errors) => {
      setFieldErrors(errors);
      const first = [...form.elements].find(
        (element) => element instanceof HTMLInputElement && errors[element.name],
      );
      (first as HTMLInputElement | undefined)?.focus();
    };

    setFormError(null);
    const result = schema.safeParse(Object.fromEntries(new FormData(form)));
    if (!result.success) {
      const errors: Errors = {};
      for (const issue of result.error.issues) errors[String(issue.path[0])] ??= issue.message;
      showFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    running.current = true;
    setPending(true);
    const problem = await onValid(result.data);
    running.current = false;
    setPending(false);
    if (typeof problem === "string") setFormError(problem);
    else if (problem) showFieldErrors(problem);
  }

  // Before the page's JavaScript has loaded, the browser submits the form itself. Its default, GET,
  // would put the password into the address bar and the history.
  const formProps = { method: "post", noValidate: true, onSubmit };
  return { formProps, pending, formError, fieldErrors };
}
