/** What the actions of decks and quizzes return. Next.js hides the text of thrown errors in production. */
export type ActionError = { ok: false; error: string; field?: string };
export type Result<Data = undefined> = { ok: true; data: Data } | ActionError;

export const fail = (error: string, field?: string): ActionError => ({ ok: false, error, field });
export const DONE = { ok: true as const, data: undefined };

export const SIGNED_OUT = "You're signed out. Sign in again in another tab, then try again.";
export const DECK_GONE = "This deck is no longer there. It may have been deleted in another tab.";
export const QUIZ_GONE = "This quiz is no longer there. It may have been deleted in another tab.";
