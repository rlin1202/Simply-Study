export type SaveState = "idle" | "saving" | "saved" | "retrying" | "ended";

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
  /** Resolves to false if the session has ended, and rejects if the server can't be reached. */
  save: (text: string) => Promise<boolean>;
  onState: (state: SaveState) => void;
}) {
  // The newest text that no save has taken yet.
  let unsaved: string | null = null;
  let isSaving = false;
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
      const isActive = await save(text);
      if (!isActive) {
        unsaved = null;
        onState("ended");
      } else if (unsaved === null) {
        onState("saved");
      }
    } catch {
      // Newer text replaces the text that failed.
      unsaved ??= text;
      nextDelay = RETRY_DELAY_MS;
      onState("retrying");
    }
    isSaving = false;
    if (unsaved !== null) schedule(nextDelay);
  }

  function change(text: string) {
    unsaved = text;
    onState("saving");
    schedule(SAVE_DELAY_MS);
  }

  return { change, flush };
}
