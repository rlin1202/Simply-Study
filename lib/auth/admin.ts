/**
 * Whether this is the owner's email from ADMIN_EMAIL, which gets the admin role. Only ask it about
 * someone who is signed in, because by then the email is verified.
 */
export function isAdminEmail(email: string): boolean {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  // An unset variable must match nobody.
  return Boolean(adminEmail) && email.toLowerCase() === adminEmail;
}
