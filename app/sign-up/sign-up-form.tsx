"use client";

import { useState } from "react";

import { CheckEmail } from "@/components/auth/check-email";
import { Field, FormError, SubmitButton } from "@/components/auth/form-parts";
import { PasswordField } from "@/components/auth/password-field";
import { PersonFields } from "@/components/auth/person-fields";
import { useAuthForm } from "@/components/auth/use-auth-form";
import { postAuth, TOO_MANY_ATTEMPTS, TRY_AGAIN } from "@/lib/auth/client";
import { fullName, PASSWORD_MIN, signUpSchema } from "@/lib/auth/input";

export function SignUpForm() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { formProps, pending, formError, fieldErrors } = useAuthForm(signUpSchema, async (data) => {
    const name = fullName(data.firstName, data.lastName);
    const error = await postAuth("/sign-up/email", { ...data, name });
    if (!error) return setSentTo(data.email);
    if (error === "USERNAME_IS_ALREADY_TAKEN") {
      return { username: "This username is taken. Try another." };
    }
    return error === "TOO_MANY_REQUESTS" ? TOO_MANY_ATTEMPTS : TRY_AGAIN;
  });

  if (sentTo) {
    return (
      <CheckEmail>
        <p>
          We&apos;re sending a message to <strong className="break-words">{sentTo}</strong>. Open the link in
          it to finish.
        </p>
        <p className="text-muted-foreground">
          Nothing there after a few minutes? Look in your spam folder. To get a new link, sign in
          with your password. If the address above is wrong, reload this page and sign up again.
        </p>
      </CheckEmail>
    );
  }

  return (
    <form {...formProps} className="flex flex-col gap-4">
      <FormError>{formError}</FormError>
      <PersonFields errors={fieldErrors} />
      <Field
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        error={fieldErrors.email}
      />
      <PasswordField
        label="Password"
        name="password"
        autoComplete="new-password"
        hint={`At least ${PASSWORD_MIN} characters. A few random words work well.`}
        error={fieldErrors.password}
      />
      <SubmitButton pending={pending}>Create account</SubmitButton>
    </form>
  );
}
