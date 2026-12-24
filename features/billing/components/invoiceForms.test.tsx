import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { LinkedInvoiceForm } from './LinkedInvoiceForm'
import { StandaloneInvoiceForm } from './StandaloneInvoiceForm'
import type { EntryWithRelations } from '@/features/time-tracking/types/entry.types'

// TSX compiles the hooks to CJS in this repository; use the same query context.
const { QueryClient, QueryClientProvider } = createRequire(import.meta.url)('@tanstack/react-query')

process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://example.supabase.co'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'test'

function render(form: ReactNode) {
  const client = new QueryClient()
  const html = renderToStaticMarkup(<QueryClientProvider client={client}>{form}</QueryClientProvider>)
  client.clear()
  return html
}
const entry = {
  id: 'entry-1', client_id: 'client-1', client: { id: 'client-1', name: 'Klient' }, date: '2026-12-01',
  description: 'Práce', duration_minutes: 60, hourly_rate: 850, fixed_price: null,
} as unknown as EntryWithRelations

for (const [name, form] of [
  ['from entries', <LinkedInvoiceForm key="a" onSubmit={async () => {}} onCancel={() => {}} preselectedEntries={[entry]} />],
  ['with own items', <StandaloneInvoiceForm key="b" onSubmit={async () => {}} onCancel={() => {}} />],
] as const) {
  test(`a new invoice ${name} offers no VAT rate`, () => {
    const html = render(form)
    assert.match(html, /Datum vystavení/)
    assert.match(html, /Celkem:/)
    assert.doesNotMatch(html, /DPH|tax_rate/)
  })
}
