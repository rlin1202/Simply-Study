/**
 * Why a script can't use the database on this computer, and what to do about it. Null for any other
 * error. The codes are those of Node.js and Postgres.
 */
export function connectionProblem(code: string | undefined): string | null {
  switch (code) {
    case "ECONNREFUSED":
      return "The database doesn't answer. Start it with: docker compose up -d --wait";
    case "57P03":
      return "The database is still starting. Try again in a few seconds.";
    case "28P01":
      return "The database refused the password in DATABASE_URL.";
    case "3D000":
      return "The database named in DATABASE_URL doesn't exist.";
    default:
      return null;
  }
}
