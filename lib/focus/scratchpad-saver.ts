export type ScratchpadAnswer = "saved" | "ended" | "signed-out" | "app-updated" | "too-long";
export type SaveState = "idle" | "saving" | "retrying" | ScratchpadAnswer;

const SAVE_DELAY_MS = 800;
const RETRY_DELAY_MS = 5_000;

/**
 * Saves text shortly after typing stops, one save at a time.
 *
 * Saves must not overlap. If an older save failed while a newer one was on its way, its retry
 * would arrive last and overwrite the newer text.
 *
 * Notes and Journal use lib/autosave instead. That one needs a version number for each save, to
 * notice edits from another tab, and focus_sessions has none.
 */
export function createScratchpadSaver({
  save,
  onState,
}: {
  /** Rejects if the server can't be reached. */
  save: (text: string) => Promise<ScratchpadAnswer>;
  onState: (state: SaveState) => void;
}) {
  // The newest text that no save has taken yet.
  let unsaved: string | null = null;
  let isSaving = false;
  let isStopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function schedule(delay: number) {
    clearTimeout(timer);
    timer = setTimeout(flush, delay);
  }

  /** Saves now instead of waiting. Text typed during a save is saved after it. */
  async function flush(): Promise<void> {
    clearTimeout(timer);
    if (isSaving || unsaved === null) return;
    const text = unsaved;
    unsaved = null;
    isSaving = true;
    let nextDelay = SAVE_DELAY_MS;
    try {
      const answer = await save(text);
      if (answer === "ended") {
        unsaved = null;
        onState("ended");
      } else if (answer === "signed-out" || answer === "app-updated") {
        // Works again as soon as the student has signed in in another tab. After an update of the
        // app it never does, but the text is still not saved.
        unsaved ??= text;
        nextDelay = RETRY_DELAY_MS;
        onState(answer);
      } else if (unsaved === null) {
        // A text that is too long is tried again once it has changed.
        onState(answer);
      }
    } catch {
      // Newer text replaces the text that failed.
      unsaved ??= text;
      nextDelay = RETRY_DELAY_MS;
      onState("retrying");
    }
    isSaving = false;
    if (unsaved === null) return;
    if (!isStopped) schedule(nextDelay);
    // Text typed during that save has not been sent yet, so it still gets its one try.
    else if (unsaved !== text) await flush();
  }

  function change(text: string) {
    unsaved = text;
    onState("saving");
    schedule(SAVE_DELAY_MS);
  }

  /**
   * Saves one last time, without retries. A retry from a page that is no longer on the screen could
   * overwrite newer text from another tab.
   */
  function stop(): Promise<void> {
    isStopped = true;
    return flush();
  }

  /** Continues after `stop`, with the text that could not be saved. */
  function start(): Promise<void> {
    isStopped = false;
    return flush();
  }

  return { change, flush, start, stop };
}
