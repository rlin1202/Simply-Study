import { backupPlaces, readBackup } from "./backup-key";
import { NOT_CREATED, type SaveAnswer, type Versioned } from "./types";

export const SAVE_DELAY_MS = 800;
const FIRST_RETRY_MS = 2_000;
const LONGEST_RETRY_MS = 30_000;
/** Limits memory during a long time offline, when every pause in typing is one more try. */
const MAX_UNANSWERED = 10;

export type AutosaveStatus =
  | "saved"
  | "saving"
  /** The last try failed. It tries again by itself. */
  | "retrying"
  | "signed-out"
  | "rejected"
  /** Someone saved a newer version. Nothing is saved until `resolve` is called. */
  | "conflict"
  /** Deleted somewhere else, so there is nothing left to save to. */
  | "missing"
  /** There is no room to create it. The next change or `flush` tries again. */
  | "full";

export type AutosaveState<Draft> = {
  draft: Draft;
  status: AutosaveStatus;
  /** The server's newer version while the status is "conflict". */
  theirs: Versioned<Draft> | null;
  /** False if the browser refused to keep a copy, for example because its storage is full. */
  hasBackup: boolean;
  /** The status is "missing" because this page has just deleted it. That is no news, so nothing warns. */
  isDeletedHere: boolean;
};

export type UndoDelete = {
  /** Whether there was text that the server never got. */
  hasUnsaved: boolean;
  /** Lets the editor go on, and puts such text back into this browser. */
  putBack: () => void;
};

export type AutosaverOptions<Draft> = {
  initial: Versioned<Draft>;
  /** Unique for this text. The backup is stored under it. */
  storageKey: string;
  /** Who writes. Students can share a browser, and one must not get the text of another. */
  owner: string;
  /** The day of a journal entry. The backup needs it if the server doesn't know the entry yet. */
  day?: string;
  /** The folder in which a new note was started. Kept for the same reason. */
  folder?: string;
  /** The focus session that a new entry is about, for the same reason. */
  session?: string;
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  /** Rejects if the answer is unknown, for example when offline. */
  save: (baseVersion: number, draft: Draft) => Promise<SaveAnswer<Draft>>;
  /** Checks a backup, which an older version of the app may have written. */
  parseDraft: (value: unknown) => Draft | null;
  isSame: (a: Draft, b: Draft) => boolean;
  /**
   * Called when the server has everything, for example to update a list that shows this text.
   * That can be after the editor has left the screen.
   */
  onSaved?: () => void;
};

/**
 * Saves a draft while the student types. It has no React in it, so tests can run it directly.
 *
 * Every change goes to localStorage at once and to the server after a pause. Only one save runs
 * at a time, because each one needs the version number that the one before it returned.
 */
export class Autosaver<Draft> {
  readonly #options: AutosaverOptions<Draft>;
  readonly #listeners = new Set<() => void>();
  #state: AutosaveState<Draft>;
  #version: number;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #sending: Promise<void> | null = null;
  #failures = 0;
  /** The latest drafts whose answers never came, oldest first. The server may have any of them. */
  #unanswered: Draft[] = [];
  /** What this editor last read or wrote at `#place`. Anything else there belongs to another tab. */
  #backup: string | null = null;
  #place: string;
  #hasStarted = false;
  #isActive = false;
  #isDiscarded = false;
  /** While the server deletes the text, a save would create it again. */
  #isDeleting = false;
  /** The backup of someone else is in the way. It is neither shown nor overwritten. */
  #isStorageTaken = false;

  constructor(options: AutosaverOptions<Draft>) {
    this.#options = options;
    this.#place = options.storageKey;
    this.#version = options.initial.version;
    this.#state = {
      draft: options.initial.draft,
      status: "saved",
      theirs: null,
      hasBackup: true,
      isDeletedHere: false,
    };
  }

  // Arrow functions, so React can call them without the object.
  getState = (): AutosaveState<Draft> => this.#state;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** The editor is on screen. The first call looks for text that was never saved. */
  start(): void {
    this.#isActive = true;
    // Back to the page of a text that was deleted. Typing there saves nothing, so now it has to say so.
    if (this.#state.isDeletedHere) this.#update({ isDeletedHere: false });
    if (!this.#hasStarted) {
      this.#hasStarted = true;
      this.#restoreBackup();
    } else if (this.#needsSaving()) {
      this.#send();
    }
  }

  /**
   * The editor left the screen. Tries to save once more and then stops retrying, so that it
   * cannot compete with a newer editor for the same text. The backup stays for the next visit.
   */
  stop(): void {
    this.flush();
    this.#isActive = false;
    this.#clearTimer();
  }

  change(draft: Draft): void {
    if (this.#options.isSame(draft, this.#state.draft)) return;
    this.#writeBackup(draft);
    const { status } = this.#state;
    if (status === "conflict" || status === "missing") {
      this.#update({ draft, isDeletedHere: false });
      return;
    }
    // Keep showing a problem until a save works, so the message does not flicker.
    this.#update({ draft, status: status === "saved" ? "saving" : status });
    this.#sendAfter(SAVE_DELAY_MS);
  }

  /** Saves now instead of after the pause. Does nothing if there is nothing to save. */
  flush = (): void => {
    if (this.#needsSaving()) this.#send();
  };

  /** The student chose between their own text and the server's newer one. */
  resolve(choice: "mine" | "theirs"): void {
    const { theirs, draft } = this.#state;
    if (!theirs) return;
    this.#version = theirs.version;
    if (choice === "theirs") {
      this.#removeBackup();
      this.#update({ draft: theirs.draft, status: "saved", theirs: null });
      return;
    }
    this.#writeBackup(draft);
    this.#update({ status: "saving", theirs: null });
    this.#send();
  }

  /**
   * Deletes the text with `onServer`. If that works, its backup goes too and nothing more is saved.
   * It waits for a running save first, which could otherwise create the text right after.
   *
   * Returns what Undo has to call once the server has the text again. Next.js can keep this editor
   * for the next visit, and it would go on saying that the text was deleted.
   */
  async delete(onServer: () => Promise<void>): Promise<UndoDelete> {
    this.#isDeleting = true;
    this.#clearTimer();
    try {
      await this.#sending;
      await onServer();
    } catch (error) {
      this.#isDeleting = false;
      this.flush();
      throw error;
    }
    this.#isDiscarded = true;
    this.#clearTimer();
    const before = this.#state;
    const hasUnsaved = before.status !== "saved";
    // "missing" comes from a save after a delete whose answer got lost, or after one in another tab.
    const wasMissing = before.status === "missing";
    this.#removeBackup();
    this.#update({ status: "missing", theirs: null, isDeletedHere: true });
    const putBack = () => {
      this.#isDeleting = false;
      this.#isDiscarded = false;
      // The editor can stay on screen for a moment, so its text may be newer than at the delete.
      const { draft } = this.#state;
      const hasTyped = !this.#options.isSame(draft, before.draft);
      const status = wasMissing || (hasTyped && !hasUnsaved) ? "saving" : before.status;
      this.#update({ status, theirs: before.theirs, isDeletedHere: false });
      if (status === "saved") return;
      // For a page that isn't kept. Opening the text again saves it, as after a reload. That visit finds
      // the text of another tab first if there is one, so then this one goes to the server at once.
      this.#writeBackup(draft);
      const isFoundFirst = this.#state.hasBackup && this.#place === this.#options.storageKey;
      if (this.#isActive || !isFoundFirst) this.flush();
    };
    return { hasUnsaved, putBack };
  }

  /** The page was loaded again. Takes newer text from the server unless there are own changes. */
  receive({ version, draft }: Versioned<Draft>): void {
    if (this.#state.status !== "saved" || version <= this.#version) return;
    this.#version = version;
    this.#update({ draft });
  }

  #needsSaving(): boolean {
    return !["saved", "conflict", "missing"].includes(this.#state.status);
  }

  #sendAfter(delay: number): void {
    this.#clearTimer();
    this.#timer = setTimeout(() => this.#send(), delay);
  }

  #clearTimer(): void {
    clearTimeout(this.#timer);
    this.#timer = undefined;
  }

  #send(): void {
    this.#clearTimer();
    // The running save looks for newer changes when it ends.
    if (this.#sending || this.#isDeleting || this.#isDiscarded) return;
    const { draft } = this.#state;
    if (this.#isNothingYet(draft)) {
      this.#removeBackup();
      this.#update({ status: "saved" });
      return;
    }
    this.#sending = this.#save(draft);
  }

  /** What was typed in a new text is gone again, and the server never got any of it. */
  #isNothingYet(draft: Draft): boolean {
    const { initial, isSame } = this.#options;
    return (
      this.#version === NOT_CREATED &&
      this.#unanswered.length === 0 &&
      initial.version === NOT_CREATED &&
      isSame(draft, initial.draft)
    );
  }

  async #save(draft: Draft): Promise<void> {
    let answer: SaveAnswer<Draft> | null = null;
    try {
      answer = await this.#options.save(this.#version, draft);
    } catch {
      // The answer is unknown. Handled below.
    }
    this.#sending = null;
    // Deleted meanwhile. Any answer would only bring the backup or the retries back.
    if (this.#isDiscarded) return;

    if (answer === null) {
      this.#unanswered = [...this.#unanswered, draft].slice(-MAX_UNANSWERED);
      const delay = Math.min(FIRST_RETRY_MS * 2 ** this.#failures, LONGEST_RETRY_MS);
      this.#failures++;
      this.#update({ status: "retrying" });
      // Typing may already have planned an earlier try.
      if (this.#isActive && this.#timer === undefined) this.#sendAfter(delay);
      return;
    }

    this.#failures = 0;
    const unanswered = this.#unanswered;
    this.#unanswered = [];
    switch (answer.status) {
      case "saved":
        this.#version = answer.version;
        this.#afterSave(draft);
        return;
      case "conflict":
        if (unanswered.some((sent) => this.#options.isSame(sent, answer.draft))) {
          // The "newer" version is our own earlier save, whose answer was lost.
          this.#version = answer.version;
          this.#writeBackup(this.#state.draft);
          this.#send();
          return;
        }
        this.#clearTimer();
        this.#update({
          status: "conflict",
          theirs: { version: answer.version, draft: answer.draft },
        });
        return;
      case "missing":
        this.#clearTimer();
        this.#update({ status: "missing" });
        return;
      default:
        // The next change tries again. If it came during this save, that is now.
        this.#update({ status: answer.status });
        if (this.#timer === undefined && !this.#options.isSame(this.#state.draft, draft)) {
          this.#send();
        }
    }
  }

  #afterSave(sent: Draft): void {
    const { draft } = this.#state;
    if (this.#options.isSame(draft, sent)) {
      this.#clearTimer();
      this.#removeBackup();
      this.#update({ status: "saved" });
      this.#options.onSaved?.();
      return;
    }
    // Typed during the save. The backup must name the new version, or it would look outdated.
    this.#writeBackup(draft);
    this.#update({ status: "saving" });
    if (this.#timer === undefined) this.#send();
  }

  /**
   * Takes the first text that is waiting in this browser. If more than one tab left some, the next visit
   * finds the next one, and by then the student has to choose, because the server has the first.
   */
  #restoreBackup(): void {
    const { storage, storageKey, owner, initial, parseDraft, isSame } = this.#options;
    for (const place of backupPlaces(storageKey)) {
      let text: string | null;
      try {
        text = storage.getItem(place);
      } catch {
        return; // Unreadable storage is the same as no backup.
      }
      if (text === null) continue;
      const stored = readBackup(text);
      // Older backups name no owner. Those belong to a text that the server gives to its owner only.
      if (stored?.owner !== undefined && stored.owner !== owner) {
        if (place !== storageKey) continue;
        this.#isStorageTaken = true;
        return;
      }
      this.#place = place;
      this.#backup = text;
      // An empty draft is valid too: the student may have cleared the text.
      const draft = stored && parseDraft(stored.draft);
      if (!stored || draft === null) continue;
      if (isSame(draft, initial.draft)) {
        this.#removeBackup();
        continue;
      }
      if (stored.version === initial.version) {
        this.#update({ draft, status: "saving" });
        this.#send();
      } else {
        // The server moved on after this backup was made, so only the student can choose.
        this.#update({ draft, status: "conflict", theirs: initial });
      }
      return;
    }
  }

  /** Never replaces the text of another tab: if there is some, this one goes to the next free place. */
  #writeBackup(draft: Draft): void {
    const { owner, day, folder, session, storage, storageKey } = this.#options;
    const backup = JSON.stringify({ version: this.#version, draft, owner, day, folder, session });
    let hasBackup = false;
    try {
      const place = [this.#place, ...backupPlaces(storageKey)].find((key) => {
        const text = storage.getItem(key);
        return text === null || text === this.#backup;
      });
      if (place !== undefined && !this.#isStorageTaken) {
        storage.setItem(place, backup);
        this.#place = place;
        this.#backup = backup;
        hasBackup = true;
      }
    } catch {
      // The storage is full or blocked.
    }
    if (hasBackup !== this.#state.hasBackup) this.#update({ hasBackup });
  }

  /** Leaves the backup alone if another tab has replaced it with its own. */
  #removeBackup(): void {
    if (this.#isStorageTaken) return;
    const { storage, storageKey } = this.#options;
    try {
      if (storage.getItem(this.#place) === this.#backup) storage.removeItem(this.#place);
      if (storage.getItem(storageKey) === null) this.#place = storageKey;
    } catch {
      // Nothing to clean up if storage is not available.
    }
  }

  #update(change: Partial<AutosaveState<Draft>>): void {
    this.#state = { ...this.#state, ...change };
    for (const listener of this.#listeners) listener();
  }
}
