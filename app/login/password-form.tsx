"use client";

import { useId, useState } from "react";
import { z } from "zod";

import { Field, FormError, SubmitButton } from "@/components/auth/form-parts";
import { PasswordField } from "@/components/auth/password-field";
import { TextLink } from "@/components/auth/text-link";
import { useAuthForm } from "@/components/auth/use-auth-form";
import { useEmailCheck } from "@/components/auth/use-email-check";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { authProblem, openPage, postAuth } from "@/lib/auth/client";
import { rememberTimezone } from "@/lib/auth/timezone";

const loginSchema = z.object({
  identifier: z.string().trim().min(1, "Enter your username or email."),
  password: z.string().min(1, "Enter your password."),
  // A form leaves out a checkbox that is not ticked.
  rememberMe: z
    .literal("on")
    .optional()
    .transform((value) => value === "on"),
});

/** A username cannot contain "@", so there is no doubt which one was typed. */
function signIn({ identifier, ...rest }: z.infer<typeof loginSchema>) {
  return identifier.includes("@")
    ? postAuth("/sign-in/email", { email: identifier, ...rest })
    : postAuth("/sign-in/username", { username: identifier, ...rest });
}

export function PasswordForm() {
  const rememberId = useId();
  const [linksSent, setLinksSent] = useState(0);
  useEmailCheck(linksSent);
  const { formProps, pending, formError, fieldErrors } = useAuthForm(loginSchema, async (data) => {
    rememberTimezone();
    const error = await signIn(data);
    if (!error) return openPage("/");
    if (error === "TOO_MANY_REQUESTS" || error === "UNREACHABLE" || error === "INVALID_ORIGIN") {
      return authProblem(error);
    }
    if (error === "EMAIL_NOT_VERIFIED") {
      setLinksSent((count) => count + 1);
      return "Confirm your email first. We're sending you a new link, at most 5 an hour.";
    }
    // The same for a wrong password and an unknown account, so it reveals neither.
    return "The username, email or password isn't right.";
  });

  return (
    <form {...formProps} className="flex flex-col gap-4">
      <FormError>{formError}</FormError>
      <Field
        label="Username or email"
        name="identifier"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        error={fieldErrors.identifier}
      />
      <PasswordField
        label="Password"
        name="password"
        autoComplete="current-password"
        error={fieldErrors.password}
      />
      <div className="flex items-start gap-3">
        <Checkbox
          id={rememberId}
          name="rememberMe"
          defaultChecked
          className="mt-0.5"
          aria-describedby={`${rememberId}-hint`}
        />
        <div className="flex flex-col gap-1">
          <Label htmlFor={rememberId}>Remember me</Label>
          <p id={`${rememberId}-hint`} className="text-xs text-muted-foreground">
            Stay signed in for 30 days. Untick this on a shared computer.
          </p>
        </div>
      </div>
      <SubmitButton pending={pending}>Sign in</SubmitButton>
      <div className="flex flex-wrap justify-between gap-x-4 gap-y-2">
        <TextLink href="/sign-up">Create an account</TextLink>
        <TextLink href="/forgot-password">Forgot password?</TextLink>
      </div>
    </form>
  );
}
