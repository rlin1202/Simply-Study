"use client";

import { useState } from "react";
import { z } from "zod";

import { CheckEmail } from "@/components/auth/check-email";
import { Field, FormError, SubmitButton } from "@/components/auth/form-parts";
import { useAuthForm } from "@/components/auth/use-auth-form";
import { authProblem, postAuth } from "@/lib/auth/client";
import { emailSchema } from "@/lib/auth/input";

const schema = z.object({ email: emailSchema });

export function ForgotPasswordForm() {
  const [isSent, setIsSent] = useState(false);
  const { formProps, pending, formError, fieldErrors } = useAuthForm(schema, async (data) => {
    const error = await postAuth("/request-password-reset", data);
    if (!error) return setIsSent(true);
    return authProblem(error);
  });

  if (isSent) {
    return (
      <CheckEmail>
        <p>
          If that address has an account, a link to set a new password is on its way. We send at
          most 5 emails an hour.
        </p>
        <p className="text-muted-foreground">
          Nothing there after a few minutes? Look in your spam folder, or reload this page to ask
          for a new link.
        </p>
      </CheckEmail>
    );
  }

  return (
    <form {...formProps} className="flex flex-col gap-4">
      <FormError>{formError}</FormError>
      <Field
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        error={fieldErrors.email}
      />
      <SubmitButton pending={pending}>Send link</SubmitButton>
    </form>
  );
}
