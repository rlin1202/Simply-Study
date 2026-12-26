/**
 * The owner's email from ADMIN_EMAIL. It skips the allowlist, because an empty allowlist would
 * otherwise lock everyone out of a new deployment.
 */
export function isAdminEmail(email: string): boolean {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  // An unset variable must match nobody.
  return Boolean(adminEmail) && email.toLowerCase() === adminEmail;
}
