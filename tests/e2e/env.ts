export const BASE_URL = "http://localhost:3200";
/** The app while its database is down. Cookies ignore the port, so `userPage` is signed in here too. */
export const NO_DATABASE_URL = "http://localhost:3201";
/** Signs cookies for the test server only. It is public, so never use it anywhere else. */
export const AUTH_SECRET = "browser-tests-only-0123456789-abcdefghij";
