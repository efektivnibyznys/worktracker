import test from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { EntryLineRow } from './EntryLineRow'
import { createActivityLine, createCustomLine, withQuantity } from '../lib/activityPricing'
import type { AgreedRates, EntryLine } from '../lib/activityPricing'
import type { Activity } from '../types/activity.types'

const activity: Activity = {
  id: 'activity-1', user_id: 'user-1', name: 'X', invoice_description: null, category: null,
  pricing_type: 'hourly', price: 1000, default_minutes: 30, archived_at: null, created_at: '',
}
const fixedActivity: Activity = { ...activity, pricing_type: 'fixed', price: 350 }
const noRates: AgreedRates = { project: null, phase: null, client: null, fallback: 600 }

const render = (line: EntryLine, rates = noRates, notice = false) => renderToStaticMarkup(
  <EntryLineRow line={line} rates={rates} showAgreedRateNotice={notice} onChange={() => {}} />
).replace(/\u00a0/g, ' ')

test('an hourly line shows its amount and where the rate comes from', () => {
  const line = createActivityLine(activity, 'a')
  assert.match(render(line, { ...noRates, client: 850 }), /425 Kč/)
  for (const [html, label] of [
    [render({ ...line, manualRate: 1 }), 'Ruční sazba'],
    [render(line, { ...noRates, project: 1 }), 'Sazba projektu'],
    [render(line, { ...noRates, phase: 1 }), 'Sazba fáze'],
    [render(line, { ...noRates, client: 1 }), 'Sazba klienta'],
    [render(line), 'Sazba činnosti'],
    [render(createCustomLine('b')), 'Výchozí sazba'],
  ]) assert.ok(html.includes(label), label)
})

test('a fixed-price line shows quantity, total and that no time was recorded', () => {
  const html = render(withQuantity(createActivityLine(fixedActivity, 'a'), 2))
  assert.match(html, /Počet/)
  assert.match(html, /700 Kč/)
  assert.match(html, /čas nezapsán/)
  assert.doesNotMatch(html, /Sazba/)
  assert.doesNotMatch(render({ ...createActivityLine(fixedActivity, 'a'), minutes: 20 }), /čas nezapsán/)
})

test('a fixed price is flagged only when the client has an agreed rate', () => {
  const notice = 'Klient má sjednanou sazbu. Zkontrolujte cenu.'
  const line = createActivityLine(fixedActivity, 'a')
  assert.ok(render(line, noRates, true).includes(notice))
  assert.ok(!render(line).includes(notice))
})

test('an invalid line explains what to fix', () => {
  assert.match(render(createCustomLine('a')), /Popis je povinný/)
  assert.doesNotMatch(render(createActivityLine(activity, 'a')), /povinný|Zadejte/)
})

test('every field has a label for screen readers', () => {
  for (const line of [createActivityLine(activity, 'a'), createActivityLine(fixedActivity, 'b'), createCustomLine('c')]) {
    const html = render(line)
    const labels = new Set([...html.matchAll(/for="([^"]+)"/g)].map(match => match[1]))
    const fields = [...html.matchAll(/<(?:input|textarea)[^>]*>/g)].map(match => match[0])
    assert.ok(fields.length >= 3)
    for (const field of fields) assert.ok(labels.has(field.match(/ id="([^"]+)"/)?.[1] ?? ''), field)
  }
})
