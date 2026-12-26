import { Field } from "./form-parts";

interface Person {
  firstName: string;
  lastName: string;
  username: string;
}

/** Names and username, for sign-up, /welcome and Settings. */
export function PersonFields({
  errors,
  initial,
}: {
  errors: Partial<Record<string, string>>;
  initial?: Person;
}) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="First name"
          name="firstName"
          autoComplete="given-name"
          defaultValue={initial?.firstName}
          error={errors.firstName}
        />
        <Field
          label="Last name"
          name="lastName"
          autoComplete="family-name"
          defaultValue={initial?.lastName}
          error={errors.lastName}
        />
      </div>
      <Field
        label="Username"
        name="username"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        hint="3 to 30 letters, numbers or underscores. You can sign in with it."
        defaultValue={initial?.username}
        error={errors.username}
      />
    </>
  );
}
