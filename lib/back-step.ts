/**
 * An open form gets two steps of its own in the browser's history, so the Back button and a swipe
 * close the form instead of leaving the page. Both have the address of the page.
 *
 *     Notes → Calendar → [spare] → [form]
 *
 * Back goes to the spare step. If the form stays open, the browser goes forward again a moment
 * later, otherwise it goes on to the page's own step.
 *
 * The moment matters: Chrome drops every answer that the page waits for, also that of a save, when a
 * page moves the browser while another press of Back is still on its way. The spare step is for that
 * press. Without it, the browser would start to load the page before this one.
 *
 * Going forward is better than adding a step anew: Chrome skips a page that adds steps without a
 * click, so a second Back would leave the page after all.
 *
 * While a form is open, Next.js writes what it knows about the page into the form's step, such as
 * after a save. So the page's own step gets a copy of that when the form's steps go away. Next.js
 * must not hear of the way back itself: it would show the page with what it knew before the save,
 * and then load all of it anew.
 */
const PAGE = 0;
const SPARE = 1;
const FORM = 2;

/** Longer than a press of Back takes, and too short for three of them. */
const RETURN_AFTER_MS = 30;

type Step = {
  id: string;
  /** Where the form was opened, which is the address of the page's own step. */
  address: string;
  /** What the form's step holds now. The browser only tells about the step it is on. */
  latest: { state: object; address: string };
  /** Called on Back. Returns whether the form stays open. */
  onBack: () => boolean;
  /** Whether the form is closed, and the browser on its way to the page's own step. */
  isLeaving: boolean;
  /** Set while the browser waits below the form's step before it goes forward again. */
  returning: ReturnType<typeof setTimeout> | null;
  /** Whether it is on its way forward right now. */
  isMoving: boolean;
  closing: ReturnType<typeof setTimeout> | null;
  waiting: (() => void)[];
  stopFollowing: () => void;
};

/** Only one form can be open at a time. */
let step: Step | null = null;

/** Written into the form's two steps, because all three have the same address. */
type Mark = { formStep?: { id: string; place: number } };

function placeOf(state: unknown): number {
  const mark = (state as Mark | null)?.formStep;
  return mark && mark.id === step?.id ? mark.place : PAGE;
}

function currentStep() {
  const state = { ...(history.state as Mark | null) };
  delete state.formStep;
  return { state, address: location.href };
}

/** Next.js replaces this function too, so it can't be replaced once for good. */
function followState(): () => void {
  const replaceState = history.replaceState;
  const follow: History["replaceState"] = (state, ...rest) => {
    // Next.js doesn't know the mark and would leave it out.
    const place = placeOf(history.state);
    const mark: Mark = step && place !== PAGE ? { formStep: { id: step.id, place } } : {};
    replaceState.call(history, { ...state, ...mark }, ...rest);
    // After the form is gone, this is no longer its step.
    if (step) step.latest = currentStep();
  };
  history.replaceState = follow;
  return () => {
    if (history.replaceState === follow) history.replaceState = replaceState;
  };
}

/**
 * `instrumentation-client.ts` calls this once, before Next.js starts. Browsers call the listeners of
 * this event in the order they were added, also with `capture`, so a form that adds one comes too late.
 */
export function hearBackBeforeNext() {
  window.addEventListener("popstate", onPopState);
}

function onPopState(event: PopStateEvent) {
  if (!step) return;
  step.isMoving = false;
  const place = placeOf(event.state);
  if (place === FORM) {
    event.stopImmediatePropagation();
    // The Forward button was faster.
    stopReturning();
    // The form was closed while the browser was on its way here.
    if (step.isLeaving) leave();
    return;
  }
  // The browser went to another page, such as after a long press on Back.
  if (location.href !== step.address) return finish();
  event.stopImmediatePropagation();
  if (!step.isLeaving) {
    if (step.onBack()) {
      step.returning ??= setTimeout(goForward, RETURN_AFTER_MS);
      return;
    }
  }
  leave();
}

function goForward() {
  if (!step) return;
  step.returning = null;
  step.isMoving = true;
  history.go(FORM - placeOf(history.state));
}

function stopReturning() {
  if (step?.returning) clearTimeout(step.returning);
  if (step) step.returning = null;
}

/** Goes to the page's own step. If that takes a move, `onPopState` calls this again after it. */
function leave() {
  if (!step) return;
  step.isLeaving = true;
  if (step.isMoving) return;
  stopReturning();
  const { latest } = step;
  const place = placeOf(history.state);
  if (place !== PAGE) return history.go(-place);
  finish();
  history.replaceState(latest.state, "", latest.address);
}

function finish() {
  if (!step) return;
  stopReturning();
  const { waiting, closing, stopFollowing } = step;
  if (closing) clearTimeout(closing);
  step = null;
  stopFollowing();
  waiting.forEach((resolve) => resolve());
}

/** Call this when a form opens. Returns what to call when it closes, however that happens. */
export function addBackStep(onBack: () => boolean): () => void {
  if (step?.closing && !step.isLeaving) {
    // React runs effects twice in development, and one form can follow another right away.
    clearTimeout(step.closing);
    step.closing = null;
    step.onBack = onBack;
  } else {
    finish();
    const id = crypto.randomUUID();
    const address = location.href;
    for (const place of [SPARE, FORM]) history.pushState({ formStep: { id, place } } satisfies Mark, "");
    step = {
      id,
      address,
      latest: currentStep(),
      onBack,
      isLeaving: false,
      returning: null,
      isMoving: false,
      closing: null,
      waiting: [],
      stopFollowing: followState(),
    };
  }
  const own = step;
  return () => {
    if (step !== own) return;
    own.closing = setTimeout(() => {
      // Back closed the form, and the browser is on its way already.
      if (own.isLeaving) return;
      // Another page is open now. The steps stay behind it.
      if (location.href !== own.latest.address) return finish();
      leave();
    });
  };
}

/** Wait for this before a form's end leads to a new step, or the browser goes back from that one. */
export const backStepGone = () =>
  new Promise<void>((resolve) => {
    if (step) step.waiting.push(resolve);
    else resolve();
  });
