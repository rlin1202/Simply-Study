import { firstNameSchema, lastNameSchema } from "./input";

/**
 * Names from Google or GitHub, to fill in the form at /welcome. A name that breaks our rules is
 * left out, because it must not stop someone from signing in.
 */
export function providerNames(first: string | undefined, last: string | undefined) {
  return {
    firstName: firstNameSchema.safeParse(first).data,
    lastName: lastNameSchema.safeParse(last).data,
  };
}

/** GitHub has one name field. The first word is a guess, which the person can correct. */
export function splitName(name: string | null | undefined) {
  const [first, ...rest] = (name ?? "").trim().split(/\s+/);
  return providerNames(first, rest.join(" "));
}
