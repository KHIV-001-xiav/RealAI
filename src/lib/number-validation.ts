/**
 * Checks database decimal scale without rejecting normal binary floating-point
 * noise (for example, 1.001 * 1000 is 1000.9999999999999 in JavaScript).
 */
export function hasMoreThanDecimalPlaces(value: number, decimalPlaces: number): boolean {
  if (!Number.isFinite(value) || !Number.isInteger(decimalPlaces) || decimalPlaces < 0 || decimalPlaces > 10) {
    return true;
  }
  const scaled = value * 10 ** decimalPlaces;
  return !Number.isFinite(scaled) || Math.abs(scaled - Math.round(scaled)) > 1e-7;
}
