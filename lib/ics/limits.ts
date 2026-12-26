/**
 * Uploaded files are untrusted, so every size that affects memory, CPU time or the database
 * has a limit. Next.js caps Server Action bodies at 1 MB by default, so an upload action
 * needs a higher `serverActions.bodySizeLimit` to reach MAX_FILE_BYTES.
 */
export const MAX_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_EVENTS = 5_000;
/** Repeating events cost time on every visit to Home and Calendar, not only on import. */
export const MAX_SERIES = 1_000;
export const MAX_EXDATES_PER_EVENT = 500;

// A UID is part of a unique index, and Postgres refuses index rows over about 2,700 bytes.
export const MAX_UID_LENGTH = 512;
export const MAX_CALENDAR_NAME_LENGTH = 100;
export const MAX_TITLE_LENGTH = 500;
export const MAX_DESCRIPTION_LENGTH = 20_000;
export const MAX_URL_LENGTH = 2_048;
export const MAX_RRULE_LENGTH = 500;
