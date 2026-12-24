import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { renderToStaticMarkup } from 'react-dom/server'
import { ActivityPicker } from './ActivityPicker'
import { EntryComposer } from './EntryComposer'
import { retryFailedQueries } from './LoadErrorNotice'
import { useAuthStore } from '@/lib/stores/authStore'
import { createCustomLine } from '../lib/activityPricing'
import { searchActivities } from '../lib/activityStats'
import type { Activity } from '../types/activity.types'

// TSX compiles the hooks to CJS in this repository; use the same query context.
const { QueryClient, QueryClientProvider, QueryObserver } = createRequire(import.meta.url)('@tanstack/react-query')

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

const renderComposer = (prepare: (client: InstanceType<typeof QueryClient>) => void = () => {}) => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-public-key'
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
  client.setQueryData(['activities'], [activity('Pevná')])
  client.setQueryData(['entries', 'activities'], [])
  prepare(client)
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}><EntryComposer onSubmit={async () => {}} /></QueryClientProvider>
  )
  client.clear()
  return html
}
const fail = (client: InstanceType<typeof QueryClient>, key: string) =>
  client.getQueryCache().find({ queryKey: [key] })!.setState({ status: 'error', error: new Error('offline') })

test('the form starts without lines and has nothing to save', () => {
  const html = renderComposer()
  assert.match(html, /Klient \*/)
  assert.match(html, /Pevná/)
  assert.doesNotMatch(html, /Uložit/)
})

test('unsaved lines return after the form was removed, and failed rates can be loaded again', () => {
  const line = { ...createCustomLine('a'), description: 'Rozepsaná práce', startTime: '09:00', endTime: '10:00' }
  const draft = JSON.stringify({ clientId: 'client-1', date: '2026-12-01', lines: [line] })
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: { getItem: () => draft } })
  // Server rendering reads the initial state of the store.
  Object.assign(useAuthStore.getInitialState(), { user: { id: 'user-1' } })
  try {
    const html = renderComposer(client => {
      client.setQueryData(['clients'], [])
      fail(client, 'clients')
    })
    assert.match(html, /Rozepsaná práce/)
    assert.match(html, /value="2026-12-01"/)
    assert.match(html, /Sazby se nepodařilo načíst\..*Zkusit znovu/)
    assert.doesNotMatch(html, /Obnovte stránku/)
  } finally {
    Object.assign(useAuthStore.getInitialState(), { user: null })
    Reflect.deleteProperty(globalThis, 'sessionStorage')
  }
})

test('a price list that failed to load is not presented as empty', () => {
  const html = renderComposer(client => {
    client.setQueryData(['activities'], [])
    fail(client, 'activities')
  })
  assert.match(html, /Ceník se nepodařilo načíst\..*Zkusit znovu/)
  assert.doesNotMatch(html, /V ceníku zatím není/)
  assert.match(html, /Vlastní zápis/)
})

test('trying again reloads only what failed', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  let isDown = true
  const calls = { failed: 0, loaded: 0 }
  const observers = [
    new QueryObserver(client, { queryKey: ['failed'], queryFn: async () => { calls.failed++; if (isDown) throw new Error('offline'); return 1 } }),
    new QueryObserver(client, { queryKey: ['loaded'], queryFn: async () => { calls.loaded++; return 2 } }),
  ]
  const stops = observers.map(observer => observer.subscribe(() => {}))
  await new Promise(resolve => setTimeout(resolve, 10))
  assert.equal(client.getQueryState(['failed'])!.status, 'error')
  isDown = false
  await retryFailedQueries(client)
  assert.equal(client.getQueryState(['failed'])!.status, 'success')
  assert.deepEqual(calls, { failed: 2, loaded: 1 })
  stops.forEach(stop => stop())
  client.clear()
})
