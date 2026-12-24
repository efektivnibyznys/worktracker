import assert from 'node:assert/strict'
import { test } from 'node:test'
import { activitySchema } from './ActivityForm'

const accepts = (pricing_type: 'hourly' | 'fixed', default_minutes: string) => activitySchema.safeParse({
  name: 'Činnost', invoice_description: '', category: '', pricing_type, price: '100', default_minutes,
}).success

test('limits hourly activities to one day and lets a fixed price plan more', () => {
  assert.equal(accepts('hourly', '1440'), true)
  assert.equal(accepts('hourly', '1441'), false)
  assert.equal(accepts('fixed', '1800'), true)
  assert.equal(accepts('fixed', '10000'), true)
  assert.equal(accepts('fixed', '10001'), false)
  assert.equal(accepts('fixed', '1.5'), false)
  assert.equal(accepts('fixed', ''), true)
})
