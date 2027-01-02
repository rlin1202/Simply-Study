/**
 * An open form gets steps of its own in the browser's history, so the Back button and a swipe close
 * the form instead of leaving the page. They all have the address of the page.
 *
 *     Notes → Calendar → [spare] → [spare] → [form]
 *
 * Back goes to a spare step. If the form closes, the browser goes on to the page's own step. If it
 * stays open, the browser stays there, and goes forward again on the next click, touch or key.
 *
 * It doesn't go forward right away, because a second press of Back can be on its way. If a page moves
 * the browser at that moment, the press gets lost, and Chrome drops every answer that the page waits
 * for, also that of a save. Someone who clicks or types isn't pressing Back.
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
const FORM = 3;

/**
 * With the spare steps used up, the next press would leave the page, so then the browser goes forward
 * without a click. Longer than a press of Back takes, and shorter than the time between two.
 */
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
  /** Set while the browser waits on the page's own step before it goes forward again. */
  returning: ReturnType<typeof setTimeout> | null;
  /** Whether it is on its way forward right now. */
  isMoving: boolean;
  closing: ReturnType<typeof setTimeout> | null;
  waiting: (() => void)[];
  stopFollowing: () => void;
};

/** One for all open forms. A form over another has none of its own: see `FormDialog`. */
let step: Step | null = null;

/** Written into the form's steps, because they have the same address as the page's own. */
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
      if (place === PAGE) step.returning ??= setTimeout(goForward, RETURN_AFTER_MS);
      return;
    }
  }
  leave();
}

/** Also called on every click and key, and then mostly has nothing to do. */
function goForward() {
  if (!step || step.isLeaving) return;
  stopReturning();
  const place = placeOf(history.state);
  // `go(0)` would load the page again.
  if (place === FORM || location.href !== step.latest.address) return;
  step.isMoving = true;
  history.go(FORM - place);
}

const INPUT = ["pointerdown", "keydown"] as const;

function stopReturning() {
  if (step?.returning) clearTimeout(step.returning);
  if (step) step.returning = null;
}

/** Goes to the page's own step. If that takes a move, `onPopState` calls this again after it. */
function leave() {
  if (!step) return;
  step.isLeaving = true;
  const { latest, isMoving } = step;
  const place = placeOf(history.state);
  // On its way forward, and `onPopState` hears when it is there. Only from the page's own step can
  // another press have stopped it.
  if (isMoving && place !== PAGE) return;
  stopReturning();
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
  INPUT.forEach((type) => window.removeEventListener(type, goForward, true));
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
    for (let place = PAGE + 1; place <= FORM; place++) {
      history.pushState({ formStep: { id, place } } satisfies Mark, "");
    }
    INPUT.forEach((type) => window.addEventListener(type, goForward, true));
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
