import test from 'node:test'
import assert from 'node:assert/strict'
import {
  getSelectableActivities,
  rankActivities,
  searchActivities,
  searchHistory,
  summarizeActivities,
} from './activityStats.ts'

const activity = (id, overrides = {}) => ({ id, name: id, category: null, archived_at: null, ...overrides })
const used = (activity_id, client_id = 'client-1', date = '2026-12-01', overrides = {}) => ({
  activity_id, client_id, date, description: '', duration_minutes: 30, hourly_rate: 1000, fixed_price: null, quantity: null, ...overrides,
})
const wrote = (description, client_id = 'client-1', date = '2026-12-01', overrides = {}) =>
  used(null, client_id, date, { description, ...overrides })
const today = '2026-12-24'
const ids = list => list.map(item => item.id)

test('activities used most for the client come first, the rest follows by overall use', () => {
  const entries = [used('b'), used('b'), used('a'), used('c', 'client-2'), used('c', 'client-2'), used('c', 'client-2')]
  assert.deepEqual(ids(rankActivities([activity('a'), activity('b'), activity('c')], entries, 'client-1', today)), ['b', 'a', 'c'])
})

test('a client without history gets the activities used most overall', () => {
  const entries = [used('b'), used('c'), used('c')]
  assert.deepEqual(ids(rankActivities([activity('a'), activity('b'), activity('c')], entries, 'new', today)), ['c', 'b'])
})

test('without any history the list follows category and name', () => {
  const list = [activity('z', { category: 'A' }), activity('č', { category: 'B' }), activity('b', { category: 'B' }), activity('d', { category: 'B' })]
  assert.deepEqual(ids(rankActivities(list, [], 'client-1', today)), ['z', 'b', 'č', 'd'])
})

test('archived activities and use older than twelve months are ignored', () => {
  const list = [activity('a'), activity('b'), activity('old', { archived_at: '2026-01-01' })]
  const entries = [used('old'), used('b', 'client-1', '2025-12-23'), used('a', 'client-1', '2025-12-24')]
  assert.deepEqual(ids(rankActivities(list, entries, 'client-1', today)), ['a'])
})

test('at most eight activities are suggested', () => {
  const list = Array.from({ length: 10 }, (_, index) => activity(`a${index}`))
  assert.equal(rankActivities(list, [], 'client-1', today).length, 8)
})

test('an archived activity can be selected only where it is already used', () => {
  const list = [activity('a'), activity('old', { archived_at: '2026-01-01' })]
  assert.deepEqual(ids(getSelectableActivities(list, null)), ['a'])
  assert.deepEqual(ids(getSelectableActivities(list, 'old')), ['a', 'old'])
})

test('the summary reports real time per piece and revenue per hour', () => {
  const summary = summarizeActivities([
    used('a', 'c', today, { duration_minutes: 60, hourly_rate: 0, fixed_price: 700, quantity: 2 }),
    used('a', 'c', today, { duration_minutes: 0, hourly_rate: 0, fixed_price: 350, quantity: 1 }),
    used('b', 'c', today, { duration_minutes: 0, hourly_rate: 0, fixed_price: 350, quantity: 1 }),
  ])
  assert.deepEqual(summary.get('a'), { usedCount: 2, averageMinutes: 30, revenuePerHour: 700 })
  assert.deepEqual(summary.get('b'), { usedCount: 1, averageMinutes: null, revenuePerHour: null })
})

test('older entries without an activity count by the words of their description', () => {
  const list = [activity('Nový návrh'), activity('Pravidelná schůzka'), activity('Úprava šablony')]
  const entries = [
    wrote('Pravidelná schůzka, úprava textů'), wrote('Pravidelné schůzky k webu'),
    wrote('Úpravy v šabloně (patička)'), wrote('Schůzka s klientem'),
  ]
  assert.deepEqual(ids(rankActivities(list, entries, 'client-1', today)), ['Pravidelná schůzka', 'Úprava šablony'])
})

test('a few letters find an activity, the most used one first', () => {
  const list = [activity('Jiná schůzka'), activity('Pravidelná schůzka'), activity('Nový návrh ve Figmě'), activity('Návrh řešení')]
  const entries = [used('Pravidelná schůzka'), used('Pravidelná schůzka'), used('Jiná schůzka')]
  assert.deepEqual(ids(searchActivities(list, 'Sch', entries)), ['Pravidelná schůzka', 'Jiná schůzka'])
  assert.deepEqual(ids(searchActivities(list, 'navr', entries)), ['Návrh řešení', 'Nový návrh ve Figmě'])
})

test('words can come in any order and with another ending', () => {
  const list = [activity('Nový návrh ve Figmě'), activity('Návrh řešení')]
  assert.deepEqual(ids(searchActivities(list, 'figma návrhy', [])), ['Nový návrh ve Figmě'])
})

test('the beginning of a word goes before letters inside a word', () => {
  const list = [activity('Import'), activity('Nastavení portálu')]
  assert.deepEqual(ids(searchActivities(list, 'port', [])), ['Nastavení portálu', 'Import'])
})

test('search in history offers each description once, this client and the newest first', () => {
  const entries = [
    wrote('Návrh stránky A', 'client-1', '2026-01-01'),
    wrote('Návrh stránky B', 'client-1', '2026-03-01'),
    wrote('návrh  stránky a', 'client-1', '2026-02-01', { duration_minutes: 45 }),
    wrote('Návrh stránky C', 'client-2', '2026-12-01'),
    wrote('Schůzka', 'client-1', '2026-12-01'),
  ]
  const found = searchHistory(entries, 'navr', 'client-1')
  assert.deepEqual(found.map(entry => entry.description), ['Návrh stránky B', 'návrh  stránky a', 'Návrh stránky C'])
  assert.equal(found[1].duration_minutes, 45)
})

test('history offers nothing without a search and leaves out fixed-price work', () => {
  const entries = [wrote('Návrh'), wrote('Návrh loga', 'client-1', today, { fixed_price: 500, hourly_rate: 0 })]
  assert.deepEqual(searchHistory(entries, '  ', 'client-1'), [])
  assert.deepEqual(searchHistory(entries, 'návrh', 'client-1').map(entry => entry.description), ['Návrh'])
  assert.equal(searchHistory(Array.from({ length: 9 }, (_, i) => wrote(`Návrh ${i}`)), 'návrh', 'client-1').length, 5)
})

test('e-mail and email, e-shop and eshop are the same word', () => {
  const list = [activity('E-mail klientovi'), activity('Úprava e-shopu')]
  assert.deepEqual(ids(searchActivities(list, 'email', [])), ['E-mail klientovi'])
  assert.deepEqual(ids(searchActivities(list, 'eshop', [])), ['Úprava e-shopu'])
  assert.deepEqual(ids(searchActivities(list, 'shop', [])), ['Úprava e-shopu'])
  assert.equal(searchHistory([wrote('Odeslaný email')], 'e-mail', 'client-1').length, 1)
})

test('with equal use, a name that begins with the search goes first', () => {
  const list = [activity('Další příjemce e-mailu'), activity('E-mail klientovi')]
  assert.deepEqual(ids(searchActivities(list, 'email', [])), ['E-mail klientovi', 'Další příjemce e-mailu'])
  assert.equal(searchActivities(list, 'email', [used('Další příjemce e-mailu')])[0].id, 'Další příjemce e-mailu')
})
