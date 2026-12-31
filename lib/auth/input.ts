import { z } from "zod";

/** The forms use these rules for quick feedback, and the server applies them again. */

export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;

const personName = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `Enter your ${label}.`)
    .max(50, `Use at most 50 characters for your ${label}.`)
    // Line breaks and other invisible control characters.
    .regex(/^\P{Cc}*$/u, `Your ${label} contains a character that can't be used.`);

export const firstNameSchema = personName("first name");
export const lastNameSchema = personName("last name");

/** The form in which usernames are stored, looked up and counted. */
export const normalizeUsername = (value: string) => value.trim().toLowerCase();

/** Stored in lowercase, so "Ryan" and "ryan" are one username. Matches the database's CHECK. */
export const usernameSchema = z
  .string()
  .overwrite(normalizeUsername)
  .min(3, "Use at least 3 characters.")
  .max(30, "Use at most 30 characters.")
  .regex(/^[a-z0-9_]+$/, "Use only the letters a to z, numbers and underscores.");

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter an email address, such as name@example.com."));

/**
 * Length is the only rule. Required symbols lead to predictable passwords such as "Password1!".
 */
export const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`)
  .max(PASSWORD_MAX, `Use at most ${PASSWORD_MAX} characters.`);

export const personSchema = z.object({
  firstName: firstNameSchema,
  lastName: lastNameSchema,
  username: usernameSchema,
});

export const signUpSchema = personSchema.extend({
  email: emailSchema,
  password: newPasswordSchema,
});

export const fullName = (firstName: string, lastName: string) => `${firstName} ${lastName}`;
