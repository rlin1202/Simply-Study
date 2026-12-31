/**
 * An open form gets a step of its own in the browser's history, so the Back button and a swipe close
 * the form instead of leaving the page. It has the address of the page.
 *
 *     Notes → Calendar → [form]     Back takes the form's step away. If the student wants to go on
 *                                   typing, the browser goes forward to it again.
 *
 * Going forward is better than adding the step anew: Chrome skips a page that adds steps without a
 * click, so a second Back would leave the page after all.
 *
 * While a form is open, Next.js writes what it knows about the page into the form's step, such as
 * after a save. So the page's own step gets a copy of that when the form's step goes away. Next.js
 * must not hear of the way back itself: it would show the page with what it knew before the save,
 * and then load all of it anew.
 */
type Step = {
  /** Where the form was opened, which is the address of the page's own step. */
  address: string;
  /** What the form's step holds now. The browser only tells about the step it is on. */
  latest: { state: unknown; address: string };
  /** Called on Back. Returns whether the form stays open. */
  onBack: () => boolean;
  /** Why the browser is moving, if this file told it to. */
  moving: "forward" | "away" | null;
  closing: ReturnType<typeof setTimeout> | null;
  waiting: (() => void)[];
  stopFollowing: () => void;
};

/** Only one form can be open at a time. */
let step: Step | null = null;

const currentStep = () => ({ state: history.state as unknown, address: location.href });

/** Next.js replaces this function too, so it can't be replaced once for good. */
function followState(): () => void {
  const replaceState = history.replaceState;
  const follow: History["replaceState"] = (...change) => {
    replaceState.apply(history, change);
    // After the browser has gone back, this is no longer the form's step.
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
  const { moving, latest } = step;
  step.moving = null;
  if (moving === "forward") return event.stopImmediatePropagation();
  // The browser went to another page, such as after a long press on Back.
  if (location.href !== step.address) return finish();
  event.stopImmediatePropagation();
  if (moving === null && step.onBack()) {
    step.moving = "forward";
    history.forward();
    return;
  }
  finish();
  history.replaceState(latest.state, "", latest.address);
}

function finish() {
  if (!step) return;
  const { waiting, closing, stopFollowing } = step;
  if (closing) clearTimeout(closing);
  step = null;
  stopFollowing();
  waiting.forEach((resolve) => resolve());
}

/** Call this when a form opens. Returns what to call when it closes, however that happens. */
export function addBackStep(onBack: () => boolean): () => void {
  if (step?.closing && step.moving === null) {
    // React runs effects twice in development, and one form can follow another right away.
    clearTimeout(step.closing);
    step.closing = null;
    step.onBack = onBack;
  } else {
    finish();
    const address = location.href;
    history.pushState(null, "");
    step = {
      address,
      latest: currentStep(),
      onBack,
      moving: null,
      closing: null,
      waiting: [],
      stopFollowing: followState(),
    };
  }
  const own = step;
  return () => {
    if (step !== own) return;
    own.closing = setTimeout(() => {
      // Another page is open now. The step stays behind it.
      if (location.href !== own.latest.address) return finish();
      own.moving = "away";
      history.back();
    });
  };
}

/** Wait for this before a form's end leads to a new step, or the browser goes back from that one. */
export const backStepGone = () =>
  new Promise<void>((resolve) => {
    if (step) step.waiting.push(resolve);
    else resolve();
  });
