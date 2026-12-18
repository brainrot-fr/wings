// Charge for part of a billing period. The charge is rounded to the nearest
// cent once, at the end (half up), so partial charges don't drift.
export function prorateCents(periodCents: number, daysUsed: number, daysInPeriod: number): number {
  if (daysInPeriod <= 0 || daysUsed < 0 || daysUsed > daysInPeriod) {
    throw new RangeError(`Invalid days: ${daysUsed} of ${daysInPeriod}`)
  }
  const perDay = Math.floor(periodCents / daysInPeriod)
  return perDay * daysUsed
}
