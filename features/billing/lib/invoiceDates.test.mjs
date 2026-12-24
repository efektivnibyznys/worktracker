import test from 'node:test'
import assert from 'node:assert/strict'
import { getDefaultInvoiceDates } from './invoiceDates.ts'

test('an invoice created just after midnight on New Year belongs to the new year', () => {
  const previous = process.env.TZ
  process.env.TZ = 'Europe/Prague'
  try {
    assert.deepEqual(getDefaultInvoiceDates(14, new Date('2026-12-31T23:30:00Z')),
      { issueDate: '2027-01-01', dueDate: '2027-01-15' })
    // The clock change must not move the due date.
    assert.equal(getDefaultInvoiceDates(14, new Date('2026-10-20T22:15:00Z')).dueDate, '2026-11-04')
  } finally {
    if (previous === undefined) delete process.env.TZ
    else process.env.TZ = previous
  }
})
