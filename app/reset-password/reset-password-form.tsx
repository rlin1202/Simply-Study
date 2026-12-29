"use client";

import { z } from "zod";

import { FormError, SubmitButton } from "@/components/auth/form-parts";
import { PasswordField } from "@/components/auth/password-field";
import { useAuthForm } from "@/components/auth/use-auth-form";
import { openPage, postAuth, TOO_MANY_ATTEMPTS, TRY_AGAIN } from "@/lib/auth/client";
import { newPasswordSchema, PASSWORD_MIN } from "@/lib/auth/input";

const schema = z.object({ newPassword: newPasswordSchema });
const BAD_LINK = "This link has expired or was already used. Send a new one below.";

export function ResetPasswordForm({ token }: { token: string }) {
  const { formProps, pending, formError, fieldErrors } = useAuthForm(schema, async (data) => {
    if (!token) return BAD_LINK;
    const error = await postAuth("/reset-password", { ...data, token });
    if (!error) return openPage("/login?reset=1");
    if (error === "INVALID_TOKEN") return BAD_LINK;
    return error === "TOO_MANY_REQUESTS" ? TOO_MANY_ATTEMPTS : TRY_AGAIN;
  });

  return (
    <form {...formProps} className="flex flex-col gap-4">
      <FormError>{formError}</FormError>
      <PasswordField
        label="New password"
        name="newPassword"
        autoComplete="new-password"
        hint={`At least ${PASSWORD_MIN} characters. A few random words work well.`}
        error={fieldErrors.newPassword}
      />
      <SubmitButton pending={pending}>Save password</SubmitButton>
    </form>
  );
}
