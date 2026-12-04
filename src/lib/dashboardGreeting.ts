export function getDashboardGreetingForHour(hour: number): string {
  if (hour >= 5 && hour < 10) return 'God morgon'
  if (hour >= 10 && hour < 18) return 'Hej'
  if (hour >= 18 && hour < 22) return 'God kväll'
  return 'God natt'
}
