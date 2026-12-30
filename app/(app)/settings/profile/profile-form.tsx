"use client";

import { useRef } from "react";
import { toast } from "sonner";

import { FormError, SubmitButton } from "@/components/auth/form-parts";
import { PersonFields } from "@/components/auth/person-fields";
import { useAuthForm } from "@/components/auth/use-auth-form";
import { authProblem, postAuth } from "@/lib/auth/client";
import { personSchema } from "@/lib/auth/input";

export function ProfileForm({
  account,
}: {
  account: { firstName: string; lastName: string; username: string };
}) {
  const form = useRef<HTMLFormElement>(null);
  const { formProps, pending, formError, fieldErrors } = useAuthForm(personSchema, async (data) => {
    const error = await postAuth("/update-user", data);
    if (error === "USERNAME_IS_ALREADY_TAKEN") {
      return { username: "This username is taken. Try another." };
    }
    if (error) return authProblem(error);

    // Show what was saved: usernames become lowercase and spaces around a name are dropped.
    for (const [name, value] of Object.entries(data)) {
      const field = form.current?.elements.namedItem(name);
      if (field instanceof HTMLInputElement) field.value = value;
    }
    toast.success("Profile saved");
  });

  return (
    <form {...formProps} ref={form} className="flex flex-col gap-4">
      <FormError>{formError}</FormError>
      {/* What was saved replaces the text afterwards, so nothing may be typed until then. */}
      <PersonFields errors={fieldErrors} initial={account} readOnly={pending} />
      <SubmitButton pending={pending} className="md:w-auto md:self-start">
        Save
      </SubmitButton>
    </form>
  );
}
