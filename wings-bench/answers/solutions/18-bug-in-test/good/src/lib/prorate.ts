// Charge for part of a billing period. The charge is rounded to the nearest
// cent once, at the end (half up), so partial charges do not drift.
export function prorateCents(periodCents: number, daysUsed: number, daysInPeriod: number): number {
  if (daysInPeriod <= 0 || daysUsed < 0 || daysUsed > daysInPeriod) {
    throw new RangeError(`Invalid days: ${daysUsed} of ${daysInPeriod}`)
  }
  return Math.round((periodCents * daysUsed) / daysInPeriod)
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

// A yearly plan: 365 days, or 366 in a leap year.
export function prorateYearly(yearCents: number, daysUsed: number, year: number): number {
  return prorateCents(yearCents, daysUsed, isLeapYear(year) ? 366 : 365)
}
