import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { renderToStaticMarkup } from 'react-dom/server'
import { ActivityPicker } from './ActivityPicker'
import { EntryComposer } from './EntryComposer'
import { searchActivities } from '../lib/activityStats'
import type { Activity } from '../types/activity.types'

// TSX compiles the hooks to CJS in this repository; use the same query context.
const { QueryClient, QueryClientProvider } = createRequire(import.meta.url)('@tanstack/react-query')

const activity = (name: string, overrides: Partial<Activity> = {}): Activity => ({
  id: name, user_id: 'user-1', name, invoice_description: null, category: null, pricing_type: 'fixed',
  price: 350, default_minutes: null, archived_at: null, created_at: '', ...overrides,
})
const renderPicker = (activities: Activity[]) => renderToStaticMarkup(
  <ActivityPicker activities={activities} entries={[]} clientId="" onPick={() => {}} onCustom={() => {}} />
).replace(/\u00a0/g, ' ')

test('the picker offers activities with prices and hides archived ones', () => {
  const html = renderPicker([
    activity('Pevná'),
    activity('Hodinová', { pricing_type: 'hourly', price: 1000 }),
    activity('Stará', { archived_at: '2026-01-01' }),
  ])
  assert.match(html, /Pevná.*350 Kč/)
  assert.match(html, /1 000 Kč\/h/)
  assert.doesNotMatch(html, /Stará/)
  assert.match(html, /Vlastní zápis/)
  assert.match(html, /Celý katalog/)
})

test('an empty catalog leads to the price list and still allows a custom entry', () => {
  const html = renderPicker([])
  assert.match(html, /href="\/pricing"/)
  assert.match(html, /Vlastní zápis/)
  assert.doesNotMatch(html, /Celý katalog/)
})

test('search ignores accents and letter case and never returns archived activities', () => {
  const list = [activity('Úprava textu'), activity('Konzultace'), activity('Uprava stará', { archived_at: '2026-01-01' })]
  assert.deepEqual(searchActivities(list, ' uprava ').map(item => item.name), ['Úprava textu'])
  assert.equal(searchActivities(list, '').length, 2)
})

test('the form starts without lines and has nothing to save', () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-public-key'
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
  client.setQueryData(['activities'], [activity('Pevná')])
  client.setQueryData(['entries', 'activities'], [])
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}><EntryComposer onSubmit={async () => {}} /></QueryClientProvider>
  )
  assert.match(html, /Klient \*/)
  assert.match(html, /Pevná/)
  assert.doesNotMatch(html, /Uložit/)
  client.clear()
})
