import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { renderToStaticMarkup } from 'react-dom/server'
import { ActivityPicker, ActivitySearchResults, pickFirstResult } from './ActivityPicker'
import { EntryComposer } from './EntryComposer'
import { retryFailedQueries } from './LoadErrorNotice'
import { useAuthStore } from '@/lib/stores/authStore'
import { createCustomLine } from '../lib/activityPricing'
import { searchActivities } from '../lib/activityStats'
import type { Activity, ActivityEntry } from '../types/activity.types'

// TSX compiles the hooks to CJS in this repository; use the same query context.
const { QueryClient, QueryClientProvider, QueryObserver } = createRequire(import.meta.url)('@tanstack/react-query')

const activity = (name: string, overrides: Partial<Activity> = {}): Activity => ({
  id: name, user_id: 'user-1', name, invoice_description: null, category: null, pricing_type: 'fixed',
  price: 350, default_minutes: null, archived_at: null, created_at: '', ...overrides,
})
const renderPicker = (activities: Activity[]) => renderToStaticMarkup(
  <ActivityPicker activities={activities} entries={[]} clientId="" onPick={() => {}} onPickHistory={() => {}} onCustom={() => {}} />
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
  assert.deepEqual(searchActivities(list, ' uprava ', []).map(item => item.name), ['Úprava textu'])
  assert.equal(searchActivities(list, '', []).length, 2)
})

const pastEntry = (description: string): ActivityEntry => ({
  activity_id: null, client_id: 'client-1', date: '2026-12-01', description, duration_minutes: 45,
  hourly_rate: 850, fixed_price: null, quantity: null,
})
const renderResults = (search: string, activities: Activity[], entries: ActivityEntry[]) => renderToStaticMarkup(
  <ActivitySearchResults
    search={search} activities={activities} entries={entries} clientId="client-1"
    onPick={() => {}} onPickHistory={() => {}} onCustom={() => {}}
  />
)

test('the search is visible right away, without opening the catalog', () => {
  assert.match(renderPicker([activity('Pevná')]), /type="search"/)
  assert.match(renderPicker([]), /type="search"/)
})

test('search offers activities, earlier descriptions and the typed text itself', () => {
  const html = renderResults('navr', [activity('Nový návrh'), activity('Schůzka')], [pastEntry('Návrh stránky kontakt'), pastEntry('Schůzka')])
  assert.match(html, /Nový návrh.*Z vašich záznamů.*Návrh stránky kontakt.*45 min.*Zapsat „navr“/)
  assert.doesNotMatch(html, /Schůzka/)
})

test('search without a match still lets the typed text be saved', () => {
  const html = renderResults('něco jiného', [activity('Schůzka')], [])
  assert.match(html, /Zapsat „něco jiného“/)
  assert.doesNotMatch(html, /Z vašich záznamů/)
})

test('Enter picks the first activity, or the typed text when no activity matches', () => {
  const picked: string[] = []
  const pick = (search: string) => pickFirstResult({
    search, activities: [activity('Jiná schůzka'), activity('Schůzka')], entries: [], clientId: '',
    onPick: item => picked.push(item.name), onCustom: text => picked.push(`text:${text}`),
  })
  pick('sch')
  pick(' telefonát ')
  pick('  ')
  assert.deepEqual(picked, ['Schůzka', 'text:telefonát'])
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
