import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { calculateChildAge, parseOptionalBirthSelection } from '../src/lib/childAge.ts'

const migration = readFileSync(new URL('../supabase/migrations/20261204110000_child_birth_month_year.sql', import.meta.url), 'utf8')
const familyAdmin = readFileSync(new URL('../src/lib/familyAdmin.ts', import.meta.url), 'utf8')
const component = readFileSync(new URL('../src/features/family/FamilyManagement.tsx', import.meta.url), 'utf8')
const types = readFileSync(new URL('../src/lib/database.types.ts', import.meta.url), 'utf8')

test('age calculation expresses infant and year-plus-month ages', () => {
  assert.deepEqual(calculateChildAge(10, 2026, new Date(2026, 11, 4)), { months: 2, label: '2 månader' })
  assert.deepEqual(calculateChildAge(1, 2026, new Date(2026, 11, 4)), { months: 11, label: '11 månader' })
  assert.deepEqual(calculateChildAge(9, 2025, new Date(2026, 11, 4)), { months: 15, label: '1 år och 3 månader' })
  assert.deepEqual(calculateChildAge(6, 2022, new Date(2026, 11, 4)), { months: 54, label: '4 år och 6 månader' })
})

test('age calculation handles exact years, singular month, year rollover, and invalid or missing data', () => {
  assert.deepEqual(calculateChildAge(12, 2025, new Date(2026, 11, 1)), { months: 12, label: '1 år' })
  assert.deepEqual(calculateChildAge(12, 2025, new Date(2026, 0, 1)), { months: 1, label: '1 månad' })
  assert.deepEqual(calculateChildAge(12, 2025, new Date(2026, 1, 1)), { months: 2, label: '2 månader' })
  assert.equal(calculateChildAge(null, null, new Date(2026, 5, 1)), null)
  assert.equal(calculateChildAge(13, 2024, new Date(2026, 5, 1)), null)
  assert.equal(calculateChildAge(8, 2027, new Date(2026, 5, 1)), null)
})

test('birth selections are optional and parsed for create and edit requests', () => {
  assert.deepEqual(parseOptionalBirthSelection('', ''), { birthMonth: null, birthYear: null })
  assert.deepEqual(parseOptionalBirthSelection('5', '2022'), { birthMonth: 5, birthYear: 2022 })
  assert.match(familyAdmin, /createHouseholdMember[\s\S]*?p_birth_month: birth\.birthMonth,[\s\S]*?p_birth_year: birth\.birthYear/)
  assert.match(familyAdmin, /updateHouseholdMember[\s\S]*?p_birth_month: birth\.birthMonth,[\s\S]*?p_birth_year: birth\.birthYear/)
  assert.match(component, /createHouseholdMember\(familyId, memberName\.trim\(\), memberRole,[\s\S]*?parseOptionalBirthSelection\(memberBirthMonth, memberBirthYear\)/)
  assert.match(component, /updateHouseholdMember\(memberId, editName\.trim\(\), editRole,[\s\S]*?parseOptionalBirthSelection\(editBirthMonth, editBirthYear\)/)
  assert.match(component, /editRole === 'child' \? parseOptionalBirthSelection\(editBirthMonth, editBirthYear\) : \{ birthMonth: null, birthYear: null \}/)
  assert.match(familyAdmin, /p_birth_month: birth\.birthMonth,[\s\S]*?p_birth_year: birth\.birthYear/)
})

const exactChildUpdate = /birth_month = case when p_role = 'child' then p_birth_month else null end,[\s\S]*?birth_year = case when p_role = 'child' then p_birth_year else null end/

test('existing child birth values can be changed to the exact submitted month and year', () => {
  assert.match(migration, exactChildUpdate)
  assert.doesNotMatch(migration, /birth_(month|year) = case when p_role = 'child' then coalesce\(/)
  assert.deepEqual(parseOptionalBirthSelection('4', '2020'), { birthMonth: 4, birthYear: 2020 })
})

test('clearing both child birth fields writes NULL instead of preserving prior values', () => {
  assert.match(migration, exactChildUpdate)
  assert.deepEqual(parseOptionalBirthSelection('', ''), { birthMonth: null, birthYear: null })
})

test('empty birth selections stay NULL in create and update paths', () => {
  assert.match(migration, /values \(p_family_id, null, btrim\(p_display_name\), p_role, p_birth_month, p_birth_year\)/)
  assert.match(migration, exactChildUpdate)
  assert.deepEqual(parseOptionalBirthSelection('', ''), { birthMonth: null, birthYear: null })
})

test('existing child profiles without birth details remain valid and display no calculated age', () => {
  assert.equal(calculateChildAge(null, null, new Date(2026, 5, 1)), null)
  assert.match(migration, /add column birth_month smallint,[\s\S]*?add column birth_year integer/)
  assert.doesNotMatch(migration, /alter column birth_(month|year) set not null/i)
  assert.match(component, /calculateChildAge\(member\.birth_month, member\.birth_year, calendarDate\)/)
})

test('child profile UI allows month and year on creation and editing and leaves missing data optional', () => {
  assert.match(component, /F\\u00f6delsem\\u00e5nad/)
  assert.match(component, /F\\u00f6delse\\u00e5r/)
  assert.match(component, /memberBirthMonth/)
  assert.match(component, /editBirthMonth/)
  assert.match(component, /member\.birth_month, member\.birth_year, calendarDate/)
  assert.match(component, /F\\u00f6delsem\\u00e5nad och -\\u00e5r saknas/)
  assert.match(component, /nextMonth = new Date\(now\.getFullYear\(\), now\.getMonth\(\) \+ 1, 1\)/)
})

test('birth data is nullable for existing members and remains available through the family-scoped API', () => {
  assert.match(migration, /add column birth_month smallint,[\s\S]*?add column birth_year integer/)
  assert.match(migration, /birth_month between 1 and 12/)
  assert.match(migration, /birth_year between 1900 and 2200/)
  assert.match(familyAdmin, /\.select\('id, display_name, role, user_id, created_at, birth_month, birth_year'\)[\s\S]*?\.eq\('family_id', familyId\)/)
  assert.match(types, /birth_month: number \| null; birth_year: number \| null/)
})

test('create and update RPC retain family-admin authorization and existing RLS is not weakened', () => {
  assert.match(migration, /create function public\.create_household_member\([\s\S]*?security definer[\s\S]*?set search_path = ''[\s\S]*?set row_security = off[\s\S]*?familyhub_private\.is_family_admin\(p_family_id\)/i)
  assert.match(migration, /create function public\.update_household_member\([\s\S]*?security definer[\s\S]*?set search_path = ''[\s\S]*?set row_security = off[\s\S]*?familyhub_private\.is_family_admin\(member_family_id\)/i)
  assert.match(migration, /revoke all on function public\.create_household_member\(uuid, text, text, smallint, integer\) from public, anon, authenticated/i)
  assert.match(migration, /grant execute on function public\.create_household_member\(uuid, text, text, smallint, integer\) to authenticated/i)
  assert.doesNotMatch(migration, /alter table public\.family_members enable row level security|drop policy|create policy/i)
  assert.doesNotMatch(familyAdmin, /\.from\('family_members'\)\.(insert|update)/)
})
