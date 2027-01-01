/** A soft sound of two notes, made by the browser, so there is no file to load. */

/** Up for work, down for a break, so that they can be told apart without looking. */
const NOTES = { work: [523.25, 659.25], break: [659.25, 523.25] };
const VOLUME = 0.15;
const NOTE_GAP = 0.35;
const NOTE_LENGTH = 1.4;

/** Waiting longer means that the browser refused. The chime would otherwise come with the next click. */
const MAX_WAIT_MS = 2_000;

let context: AudioContext | null = null;
/** How many chimes sound right now. */
let playing = 0;

function rest() {
  if (playing === 0) context?.suspend().catch(() => {});
}

/**
 * Has to run while the student presses a button, because browsers refuse sound from a page that
 * nobody has touched. Safari wants the press itself, so this can't wait until the phase ends.
 */
export function prepareChime() {
  try {
    context ??= new AudioContext();
    // Turned off again until it is needed, which saves battery.
    context.resume().then(rest, () => {});
  } catch {
    // No sound in this browser. The timer works without it.
  }
}

/** False if this page can't make a sound, so that another tab can do it. */
export const canChime = () => context !== null;

/** `next` is the phase that starts now. Resolves once the chime is over. */
export async function playChime(next: keyof typeof NOTES): Promise<void> {
  if (!context) return;
  const audio = context;
  playing += 1;
  try {
    const asked = Date.now();
    await audio.resume();
    if (Date.now() - asked > MAX_WAIT_MS) return;
    const start = audio.currentTime + 0.05;
    await Promise.all(
      NOTES[next].map((frequency, index) => playNote(audio, frequency, start + index * NOTE_GAP)),
    );
  } finally {
    playing -= 1;
    rest();
  }
}

/** A short rise and a long fall, like a bell. A hard start or end would click. */
function playNote(audio: AudioContext, frequency: number, from: number): Promise<void> {
  const note = new OscillatorNode(audio, { type: "sine", frequency });
  const volume = new GainNode(audio, { gain: 0 });
  volume.gain.setValueAtTime(0, from);
  volume.gain.linearRampToValueAtTime(VOLUME, from + 0.02);
  volume.gain.exponentialRampToValueAtTime(0.0001, from + NOTE_LENGTH);
  note.connect(volume).connect(audio.destination);
  note.start(from);
  note.stop(from + NOTE_LENGTH);
  return new Promise((resolve) => (note.onended = () => resolve()));
}
