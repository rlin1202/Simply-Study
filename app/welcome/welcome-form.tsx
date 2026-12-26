"use client";

import { FormError, SubmitButton } from "@/components/auth/form-parts";
import { PersonFields } from "@/components/auth/person-fields";
import { useAuthForm } from "@/components/auth/use-auth-form";
import { openPage, postAuth, TOO_MANY_ATTEMPTS, TRY_AGAIN } from "@/lib/auth/client";
import { personSchema } from "@/lib/auth/input";

export function WelcomeForm({
  account,
}: {
  account: { firstName: string; lastName: string; username: string };
}) {
  const { formProps, pending, formError, fieldErrors } = useAuthForm(personSchema, async (data) => {
    const error = await postAuth("/update-user", data);
    if (!error) return openPage("/tasks");
    if (error === "USERNAME_IS_ALREADY_TAKEN") {
      return { username: "This username is taken. Try another." };
    }
    return error === "TOO_MANY_REQUESTS" ? TOO_MANY_ATTEMPTS : TRY_AGAIN;
  });

  return (
    <form {...formProps} className="flex flex-col gap-4">
      <FormError>{formError}</FormError>
      <PersonFields errors={fieldErrors} initial={account} />
      <SubmitButton pending={pending}>Continue</SubmitButton>
    </form>
  );
}
