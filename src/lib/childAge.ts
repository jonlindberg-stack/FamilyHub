export type ChildAge = {
  months: number
  label: string
}

export type ChildBirthSelection = {
  birthMonth: number | null
  birthYear: number | null
}

export function calculateChildAge(
  birthMonth: number | null | undefined,
  birthYear: number | null | undefined,
  at: Date = new Date(),
): ChildAge | null {
  if (birthMonth == null || birthYear == null) return null
  if (!Number.isInteger(birthMonth) || !Number.isInteger(birthYear)) return null
  if (birthMonth < 1 || birthMonth > 12 || birthYear < 1900) return null

  const months = (at.getFullYear() - birthYear) * 12 + (at.getMonth() + 1 - birthMonth)
  if (months < 0) return null

  const years = Math.floor(months / 12)
  const remainingMonths = months % 12
  const label = years === 0
    ? `${months} ${months === 1 ? 'månad' : 'månader'}`
    : remainingMonths === 0
      ? `${years} år`
      : `${years} år och ${remainingMonths} ${remainingMonths === 1 ? 'månad' : 'månader'}`

  return { months, label }
}

export function parseOptionalBirthSelection(month: string, year: string) {
  return {
    birthMonth: month ? Number(month) : null,
    birthYear: year ? Number(year) : null,
  }
}
