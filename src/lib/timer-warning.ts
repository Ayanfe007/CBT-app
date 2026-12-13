export const FINAL_FIVE_MINUTES_SECONDS = 5 * 60;

/** Student warning threshold only; this never changes the server timer. */
export function isInFinalFiveMinutes(secondsRemaining: number): boolean {
  return (
    Number.isFinite(secondsRemaining) &&
    secondsRemaining > 0 &&
    secondsRemaining <= FINAL_FIVE_MINUTES_SECONDS
  );
}
