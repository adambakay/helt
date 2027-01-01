/** Hands the exercise picker's result to whichever screen opened it. */
let receiver: ((names: string[]) => void) | null = null;

export function pickExercises(onPicked: (names: string[]) => void): void {
  receiver = onPicked;
}

export function deliverExercises(names: string[]): void {
  receiver?.(names);
  receiver = null;
}
