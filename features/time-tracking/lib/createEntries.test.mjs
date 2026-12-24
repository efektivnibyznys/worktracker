import test from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import { createActivityLine, createCustomLine, getSaveBlocker, saveLabel, saveLines } from './activityPricing.ts'
import { EntryService } from '../services/entryService.ts'

const serviceWith = fetch => new EntryService(createClient('https://test.supabase.co', 'test-public-key', {
  auth: { persistSession: false, autoRefreshToken: false }, global: { fetch },
}))
const json = (body, status) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const activity = { id: 'activity-1', name: 'X', invoice_description: null, pricing_type: 'fixed', price: 350, default_minutes: null }
const lines = [createActivityLine(activity, 'a'), { ...createCustomLine('b'), description: 'Y', startTime: '09:00', endTime: '10:00' }]
const context = {
  userId: 'user-1', clientId: 'client-1', projectId: null, phaseId: null, date: '2026-12-24',
  rates: { project: null, phase: null, client: null, fallback: 850 },
}

test('entries are stored together, and repeating the request cannot store them twice', async () => {
  const requests = []
  const service = serviceWith(async (url, init) => {
    requests.push({
      method: init.method,
      conflict: new URL(url).searchParams.get('on_conflict'),
      merges: new Headers(init.headers).get('prefer').includes('resolution=merge-duplicates'),
      body: JSON.parse(init.body),
    })
    return json(requests[0].body, 201)
  })
  const rows = [{ id: 'a', description: 'X' }, { id: 'b', description: 'Y' }]
  assert.deepEqual(await service.createMany(rows), rows)
  assert.deepEqual(requests, [{ method: 'POST', conflict: 'id', merges: true, body: rows }])
})

test('a rejected batch is reported', async () => {
  const service = serviceWith(async () => json({ message: 'Rejected', code: '23514' }, 400))
  await assert.rejects(() => service.createMany([{ description: 'X' }]), error => error.message === 'Rejected')
})

test('lines leave the form only after they are saved', async () => {
  let saved
  assert.deepEqual(await saveLines(lines, context, async rows => { saved = rows }), [])
  assert.deepEqual(saved.map(row => [row.description, row.fixed_price, row.hourly_rate]), [['X', 350, 0], ['Y', null, 850]])
  assert.deepEqual(saved.map(row => row.id), ['a', 'b'])
  assert.equal(await saveLines(lines, context, async () => { throw new Error('offline') }), lines)
})

test('saving waits for the client, rates and valid lines', () => {
  const state = { clientId: '', lines: [], ratesReady: false }
  assert.equal(getSaveBlocker(state), 'Vyberte klienta')
  state.clientId = 'client-1'
  assert.equal(getSaveBlocker(state), 'Načítám sazby…')
  state.ratesReady = true
  assert.equal(getSaveBlocker(state), 'Přidejte činnost')
  state.lines = [lines[0], createCustomLine('c')]
  assert.equal(getSaveBlocker(state), 'Popis je povinný')
  state.lines = lines
  assert.equal(getSaveBlocker(state), null)
})

test('the save button uses the right Czech plural', () => {
  assert.deepEqual([1, 2, 4, 5, 22].map(saveLabel), [
    'Uložit 1 záznam', 'Uložit 2 záznamy', 'Uložit 4 záznamy', 'Uložit 5 záznamů', 'Uložit 22 záznamů',
  ])
})
