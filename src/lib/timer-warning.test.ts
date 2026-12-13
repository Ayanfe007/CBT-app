import { describe, expect, it } from 'vitest';
import {
  FINAL_FIVE_MINUTES_SECONDS,
  isInFinalFiveMinutes,
} from './timer-warning';

describe('five-minute student timer warning', () => {
  it('turns on at exactly five minutes and stays on until time expires', () => {
    expect(isInFinalFiveMinutes(FINAL_FIVE_MINUTES_SECONDS)).toBe(true);
    expect(isInFinalFiveMinutes(1)).toBe(true);
  });

  it('stays off before the threshold and at or after expiry', () => {
    expect(isInFinalFiveMinutes(FINAL_FIVE_MINUTES_SECONDS + 1)).toBe(false);
    expect(isInFinalFiveMinutes(0)).toBe(false);
    expect(isInFinalFiveMinutes(-1)).toBe(false);
  });

  it('fails closed for non-finite values', () => {
    expect(isInFinalFiveMinutes(Number.NaN)).toBe(false);
    expect(isInFinalFiveMinutes(Number.POSITIVE_INFINITY)).toBe(false);
  });
});
