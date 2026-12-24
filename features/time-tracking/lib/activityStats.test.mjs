import test from 'node:test'
import assert from 'node:assert/strict'
import { getSelectableActivities, rankActivities, summarizeActivities } from './activityStats.ts'

const activity = (id, overrides = {}) => ({ id, name: id, category: null, archived_at: null, ...overrides })
const used = (activity_id, client_id = 'client-1', date = '2026-12-01', overrides = {}) => ({
  activity_id, client_id, date, duration_minutes: 30, hourly_rate: 1000, fixed_price: null, quantity: null, ...overrides,
})
const today = '2026-12-24'
const ids = list => list.map(item => item.id)

test('activities used most for the client come first', () => {
  const entries = [used('b'), used('b'), used('a'), used('c', 'client-2'), used('c', 'client-2'), used('c', 'client-2')]
  assert.deepEqual(ids(rankActivities([activity('a'), activity('b'), activity('c')], entries, 'client-1', today)), ['b', 'a'])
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

test('at most six activities are suggested', () => {
  const list = Array.from({ length: 8 }, (_, index) => activity(`a${index}`))
  assert.equal(rankActivities(list, [], 'client-1', today).length, 6)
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
