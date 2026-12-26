"use client";

import { z } from "zod";

import { Field, FormError, SubmitButton } from "@/components/auth/form-parts";
import { TextLink } from "@/components/auth/text-link";
import { useAuthForm } from "@/components/auth/use-auth-form";
import { openPage, postAuth, TOO_MANY_ATTEMPTS, TRY_AGAIN } from "@/lib/auth/client";
import { rememberTimezone } from "@/lib/auth/timezone";

const loginSchema = z.object({
  identifier: z.string().trim().min(1, "Enter your username or email."),
  password: z.string().min(1, "Enter your password."),
});

/** A username cannot contain "@", so there is no doubt which one was typed. */
function signIn({ identifier, password }: z.infer<typeof loginSchema>) {
  return identifier.includes("@")
    ? postAuth("/sign-in/email", { email: identifier, password })
    : postAuth("/sign-in/username", { username: identifier, password });
}

export function PasswordForm() {
  const { formProps, pending, formError, fieldErrors } = useAuthForm(loginSchema, async (data) => {
    rememberTimezone();
    const error = await signIn(data);
    if (!error) return openPage("/");
    if (error === "TOO_MANY_REQUESTS") return TOO_MANY_ATTEMPTS;
    if (error === "UNREACHABLE") return TRY_AGAIN;
    if (error === "EMAIL_NOT_VERIFIED") {
      return "Confirm your email first. We've sent you a new link.";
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
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        error={fieldErrors.password}
      />
      <SubmitButton pending={pending}>Sign in</SubmitButton>
      <div className="flex flex-wrap justify-between gap-x-4 gap-y-2">
        <TextLink href="/sign-up">Create an account</TextLink>
        <TextLink href="/forgot-password">Forgot password?</TextLink>
      </div>
    </form>
  );
}
