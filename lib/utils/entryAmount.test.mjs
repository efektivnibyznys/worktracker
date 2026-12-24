import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateStats, formatEntryRate, getEntryAmount } from './calculations.ts'
import { prepareAverageRateData, prepareWeeklyActivityData } from './chartData.ts'
import { formatEntryDuration, formatTimeRange } from './time.ts'
import { calculateCustomInvoiceSubtotal } from '../../features/billing/lib/linkedInvoicePricing.ts'

const hourly = (minutes, rate) => ({ date: '2026-12-21', duration_minutes: minutes, hourly_rate: rate, fixed_price: null })
const fixed = (price, minutes = 0) => ({ date: '2026-12-21', duration_minutes: minutes, hourly_rate: 0, fixed_price: price })

test('entry amount is time multiplied by rate unless a fixed price is set', () => {
  assert.equal(getEntryAmount(hourly(90, 1000)), 1500)
  assert.equal(getEntryAmount(fixed(700)), 700)
  assert.equal(getEntryAmount(fixed(700, 45)), 700)
  assert.equal(getEntryAmount(fixed(0, 45)), 0)
})

test('totals combine hourly and fixed-price entries', () => {
  assert.equal(calculateStats([hourly(90, 1000), fixed(700)]).amount, 2200)
  assert.equal(calculateCustomInvoiceSubtotal([hourly(1, 850), fixed(700.1)]), 714.27)
})

test('missing time and fixed price are shown in words, existing formats stay the same', () => {
  assert.equal(formatTimeRange(null, null), '—')
  assert.equal(formatTimeRange('09:00:00', '10:00:00'), '09:00:00 - 10:00:00')
  assert.equal(formatTimeRange('09:00', '10:00', '–'), '09:00–10:00')
  assert.equal(formatEntryDuration(0), '—')
  assert.equal(formatEntryDuration(90), '1 h 30 min')
  assert.equal(formatEntryRate(fixed(700)), 'pevná cena')
  assert.equal(formatEntryRate(hourly(60, 850)), '850 Kč/h')
})

test('fixed prices without measured time do not distort the average rate', () => {
  const december = entries => prepareAverageRateData(entries, 2026).data[11].averageRate
  assert.equal(december([hourly(60, 1000), fixed(700)]), 1000)
  assert.equal(december([hourly(60, 1000), fixed(700, 30)]), 1133)
  assert.equal(december([fixed(700)]), 0)
})

test('days without measured time do not lower the average working day', () => {
  const monday = prepareWeeklyActivityData([hourly(120, 1000), { ...fixed(700), date: '2026-12-14' }])[0]
  assert.equal(monday.hours, 2)
  assert.equal(monday.count, 2)
})
