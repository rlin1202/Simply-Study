/** Runs in a worker. Gets the end of a phase, and sends a message at each full minute before it. */

const MINUTE = 60_000;

function wakeUp(end: number) {
  const left = end - Date.now();
  if (left <= 0) return;
  setTimeout(() => {
    postMessage(null);
    wakeUp(end);
  }, left % MINUTE || MINUTE);
}

addEventListener("message", ({ data }: MessageEvent<number>) => wakeUp(data));

export {};
