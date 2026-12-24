import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createActivityLine, createCustomLine, createHistoryLine, entryToLine, getLineAmount, getLineMinutes, hasAgreedRate,
  resolveHourlyRate, toEntryInsert, validateLine, withActivity, withQuantity,
} from './activityPricing.ts'

const activity = (overrides = {}) => ({
  id: 'activity-1', user_id: 'user-1', name: 'X', invoice_description: null, category: null,
  pricing_type: 'hourly', price: 1000, default_minutes: 30, archived_at: null, created_at: '', ...overrides,
})
const fixedActivity = activity({ id: 'activity-2', pricing_type: 'fixed', price: 350, default_minutes: 45 })
const noRates = { project: null, phase: null, client: null, fallback: 6 }
const context = (rates = noRates) => ({
  userId: 'user-1', clientId: 'client-1', projectId: null, phaseId: null, date: '2026-12-24', rates,
})

test('the first filled rate wins: manual, project, phase, client, activity, default', () => {
  const line = { ...createActivityLine(activity({ price: 5 }), 'a'), manualRate: 1 }
  const rates = { project: 2, phase: 3, client: 4, fallback: 6 }
  assert.deepEqual(resolveHourlyRate(line, rates), { rate: 1, source: 'manual' })
  line.manualRate = null
  assert.deepEqual(resolveHourlyRate(line, rates), { rate: 2, source: 'project' })
  rates.project = 0
  assert.deepEqual(resolveHourlyRate(line, rates), { rate: 3, source: 'phase' })
  rates.phase = 0
  assert.deepEqual(resolveHourlyRate(line, rates), { rate: 4, source: 'client' })
  rates.client = 0
  assert.deepEqual(resolveHourlyRate(line, rates), { rate: 5, source: 'activity' })
  line.activityRate = null
  assert.deepEqual(resolveHourlyRate(line, rates), { rate: 6, source: 'default' })
})

test('a manual rate of zero is a deliberate price', () => {
  assert.deepEqual(resolveHourlyRate({ ...createCustomLine('a'), manualRate: 0 }, { ...noRates, client: 4 }), { rate: 0, source: 'manual' })
})

test('agreed rate means a rate stored at the client, phase or project', () => {
  assert.equal(hasAgreedRate(noRates), false)
  assert.equal(hasAgreedRate({ ...noRates, client: 0 }), false)
  assert.equal(hasAgreedRate({ ...noRates, phase: 850 }), true)
})

test('an hourly activity starts with its usual time and invoice text', () => {
  const line = createActivityLine(activity({ invoice_description: 'Text na fakturu' }), 'a')
  assert.equal(line.description, 'Text na fakturu')
  assert.equal(line.minutes, 30)
  assert.equal(getLineAmount(line, noRates), 500)
  assert.equal(createActivityLine(activity({ invoice_description: ' ' }), 'a').description, 'X')
})

test('a fixed-price activity never presents the planned time as measured', () => {
  const line = createActivityLine(fixedActivity, 'a')
  assert.equal(line.minutes, null)
  assert.equal(getLineAmount(line, { ...noRates, client: 850 }), 350)
})

test('quantity multiplies the price and keeps one prefix in the description', () => {
  let line = createActivityLine(fixedActivity, 'a')
  for (const [quantity, description, amount] of [[2, '2× X', 700], [3, '3× X', 1050], [1, 'X', 350]]) {
    line = withQuantity(line, quantity)
    assert.equal(line.description, description)
    assert.equal(getLineAmount(line, noRates), amount)
  }
})

test('fixed-price work without time is saved as a price without a time range', () => {
  const row = toEntryInsert(withQuantity(createActivityLine(fixedActivity, 'a'), 2), context())
  assert.deepEqual(row, {
    user_id: 'user-1', client_id: 'client-1', project_id: null, phase_id: null, date: '2026-12-24',
    start_time: null, end_time: null, duration_minutes: 0, description: '2× X', hourly_rate: 0,
    activity_id: 'activity-2', fixed_price: 700, quantity: 2,
  })
})

test('hourly work in minutes stores the resolved rate and no fixed price', () => {
  const row = toEntryInsert(createActivityLine(activity(), 'a'), context({ ...noRates, client: 850 }))
  assert.equal(row.hourly_rate, 850)
  assert.equal(row.duration_minutes, 30)
  assert.equal(row.activity_id, 'activity-1')
  assert.deepEqual([row.start_time, row.end_time, row.fixed_price, row.quantity], [null, null, null, null])
})

test('a custom entry matches what the previous form saved', () => {
  const line = { ...createCustomLine('a'), description: ' Schůzka ', startTime: '09:00', endTime: '10:30' }
  assert.deepEqual(toEntryInsert(line, context({ ...noRates, client: 850 })), {
    user_id: 'user-1', client_id: 'client-1', project_id: null, phase_id: null, date: '2026-12-24',
    start_time: '09:00', end_time: '10:30', duration_minutes: 90, description: ' Schůzka ', hourly_rate: 850,
    activity_id: null, fixed_price: null, quantity: null,
  })
})

test('invalid lines explain what to fix', () => {
  const hourlyLine = createActivityLine(activity(), 'a')
  const fixedLine = createActivityLine(fixedActivity, 'a')
  const range = { timeMode: 'range', startTime: '', endTime: '' }
  for (const [line, message] of [
    [hourlyLine, null],
    [fixedLine, null],
    [{ ...hourlyLine, description: '  ' }, 'Popis je povinný'],
    [{ ...hourlyLine, minutes: null }, 'Zadejte čas'],
    [{ ...hourlyLine, minutes: 0 }, 'Zadejte celé minuty od 1 do 1440'],
    [{ ...hourlyLine, minutes: 1.5 }, 'Zadejte celé minuty od 1 do 1440'],
    [{ ...hourlyLine, minutes: 1441 }, 'Zadejte celé minuty od 1 do 1440'],
    [{ ...hourlyLine, ...range }, 'Zadejte čas'],
    [{ ...hourlyLine, ...range, startTime: '10:00' }, 'Zadejte čas'],
    [{ ...hourlyLine, ...range, startTime: '10:00', endTime: '10:00' }, 'Čas do musí být později než čas od'],
    [{ ...hourlyLine, manualRate: -1 }, 'Zadejte cenu 0 Kč nebo vyšší'],
    [{ ...fixedLine, ...range }, null],
    [{ ...fixedLine, ...range, startTime: '10:00' }, 'Zadejte čas'],
    [{ ...fixedLine, minutes: 0 }, 'Zadejte celé minuty od 1 do 1440'],
    [{ ...fixedLine, unitPrice: 0 }, null],
    [{ ...fixedLine, unitPrice: null }, 'Zadejte cenu 0 Kč nebo vyšší'],
    [{ ...fixedLine, unitPrice: Number.NaN }, 'Zadejte cenu 0 Kč nebo vyšší'],
    [{ ...fixedLine, quantity: 0 }, 'Počet musí být celé číslo od 1'],
    [{ ...fixedLine, quantity: 1.5 }, 'Počet musí být celé číslo od 1'],
  ]) assert.equal(validateLine(line), message)
})

test('opening and saving an entry without edits keeps every value', () => {
  const base = {
    id: 'entry-1', user_id: 'user-1', client_id: 'client-1', project_id: null, phase_id: null,
    date: '2026-12-24', created_at: '', billing_status: 'unbilled', invoice_id: null,
  }
  for (const saved of [
    { start_time: '09:00:00', end_time: '11:39:00', duration_minutes: 159, description: 'Starý záznam', hourly_rate: 850, activity_id: null, fixed_price: null, quantity: null },
    { start_time: null, end_time: null, duration_minutes: 0, description: '3× X', hourly_rate: 0, activity_id: 'activity-2', fixed_price: 100, quantity: 3 },
    { start_time: null, end_time: null, duration_minutes: 45, description: 'V ceně', hourly_rate: 0, activity_id: 'activity-2', fixed_price: 0, quantity: 1 },
    { start_time: null, end_time: null, duration_minutes: 30, description: 'X', hourly_rate: 1000, activity_id: 'activity-1', fixed_price: null, quantity: null },
  ]) {
    const { id, created_at, billing_status, invoice_id, ...expected } = { ...base, ...saved }
    // A different agreed rate now must not reprice the saved entry.
    assert.deepEqual(toEntryInsert(entryToLine({ ...base, ...saved }), context({ ...noRates, client: 9999 })), expected)
  }
})

test('choosing an activity for an existing line keeps its measured time', () => {
  const line = { ...createCustomLine('a'), description: 'Původní', startTime: '09:00', endTime: '10:00', manualRate: 850 }
  const priced = withActivity(line, fixedActivity)
  assert.equal(priced.pricingType, 'fixed')
  assert.equal(getLineAmount(priced, noRates), 350)
  assert.equal(getLineMinutes(priced), 60)
  assert.equal(priced.description, 'X')
  const back = withActivity(priced, null)
  assert.equal(back.activityId, null)
  assert.equal(back.pricingType, 'hourly')
  assert.equal(getLineMinutes(back), 60)
})

test('a line from history takes over the description, never the old time or rate', () => {
  const line = createHistoryLine({ description: 'Úprava šablony', activity_id: null, duration_minutes: 45, hourly_rate: 600 }, [], 'a')
  assert.equal(line.description, 'Úprava šablony')
  assert.equal(line.activityId, null)
  assert.equal(line.minutes, null)
  assert.equal(validateLine(line), 'Zadejte čas')
  assert.deepEqual(resolveHourlyRate(line, noRates), { rate: 6, source: 'default' })
})

test('a line from history keeps its activity unless the activity is archived', () => {
  const past = { description: 'Schůzka k webu', activity_id: 'activity-1' }
  const line = createHistoryLine(past, [activity()], 'a')
  assert.equal(line.activityId, 'activity-1')
  assert.equal(line.description, 'Schůzka k webu')
  assert.deepEqual(resolveHourlyRate(line, noRates), { rate: 1000, source: 'activity' })
  assert.equal(createHistoryLine(past, [activity({ archived_at: '2026-01-01' })], 'a').activityId, null)
})
