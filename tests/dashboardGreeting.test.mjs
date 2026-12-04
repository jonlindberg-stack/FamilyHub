import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { getDashboardGreetingForHour } from '../src/lib/dashboardGreeting.ts'

const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')

test('dashboard greeting uses the requested local-hour boundaries', () => {
  for (const [hour, expected] of [
    [4, 'God natt'], [5, 'God morgon'], [9, 'God morgon'], [10, 'Hej'],
    [17, 'Hej'], [18, 'God kväll'], [21, 'God kväll'], [22, 'God natt'], [23, 'God natt'],
  ]) {
    assert.equal(getDashboardGreetingForHour(hour), expected, `hour ${hour}`)
  }
})

test('dashboard greeting refreshes on open and when the page becomes visible without a timer', () => {
  assert.match(app, /getDashboardGreetingForHour\(new Date\(\)\.getHours\(\)\)/)
  assert.match(app, /document\.addEventListener\('visibilitychange', handleVisibility\)/)
  assert.match(app, /if \(document\.visibilityState === 'visible'\) updateGreeting\(\)/)
  assert.doesNotMatch(app, /setInterval\([^\n]*[Gg]reet/)
  assert.match(app, /\{dashboardGreeting\}, \{greetingName\}/)
})
