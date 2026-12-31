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
  readOnly,
}: {
  errors: Partial<Record<string, string>>;
  initial?: Person;
  readOnly?: boolean;
}) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="First name"
          name="firstName"
          autoComplete="given-name"
          defaultValue={initial?.firstName}
          readOnly={readOnly}
          error={errors.firstName}
        />
        <Field
          label="Last name"
          name="lastName"
          autoComplete="family-name"
          defaultValue={initial?.lastName}
          readOnly={readOnly}
          error={errors.lastName}
        />
      </div>
      <Field
        label="Username"
        name="username"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        hint="3 to 30 characters: a to z, numbers or underscores. You can sign in with it."
        defaultValue={initial?.username}
        readOnly={readOnly}
        error={errors.username}
      />
    </>
  );
}
