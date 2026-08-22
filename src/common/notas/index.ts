const NAMES = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
] as const;

export const MIN_NOTE = 24;
export const MAX_NOTE = 96;

export function clampNote(midi: number) {
  return Math.min(MAX_NOTE, Math.max(MIN_NOTE, Math.round(midi)));
}

export function notePc(midi: number) {
  return ((clampNote(midi) % 12) + 12) % 12;
}

export function noteOctave(midi: number) {
  return Math.floor(clampNote(midi) / 12) - 1;
}

export function noteName(midi: number) {
  const n = clampNote(midi);
  return `${NAMES[notePc(n)]}${noteOctave(n)}`;
}

export function noteHz(midi: number) {
  return 440 * Math.pow(2, (clampNote(midi) - 69) / 12);
}

export function noteAtPc(midi: number, pc: number) {
  return clampNote((noteOctave(midi) + 1) * 12 + pc);
}

export function noteShiftOct(midi: number, delta: number) {
  return clampNote(clampNote(midi) + delta * 12);
}

export function notesInOctave(midi: number) {
  const oct = noteOctave(midi);
  return NAMES.map((name, pc) => ({
    midi: clampNote((oct + 1) * 12 + pc),
    label: `${name}${oct}`,
  }));
}
