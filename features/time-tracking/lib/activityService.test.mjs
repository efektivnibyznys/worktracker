import test from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import { ActivityService } from '../services/activityService.ts'

const clientWith = fetch => createClient('https://test.supabase.co', 'test-public-key', {
  auth: { persistSession: false, autoRefreshToken: false }, global: { fetch },
})
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

test('all entries are read page by page with their descriptions', async () => {
  const rows = Array.from({ length: 1003 }, (_, index) => ({ activity_id: 'a', client_id: 'c', date: '2026-12-01', duration_minutes: index }))
  const urls = []
  const service = new ActivityService(clientWith(async url => {
    const { searchParams } = new URL(url)
    urls.push(searchParams)
    const offset = Number(searchParams.get('offset'))
    return json(rows.slice(offset, offset + Number(searchParams.get('limit'))))
  }))
  assert.deepEqual(await service.getActivityEntries(), rows)
  assert.deepEqual(urls.map(params => params.get('offset')), ['0', '1000'])
  assert.ok(urls.every(params => !params.has('activity_id') && params.get('select')?.includes('description') && params.get('order')?.includes('id')))
})

test('a failed read is reported instead of returning partial statistics', async () => {
  const service = new ActivityService(clientWith(async () => json({ message: 'Access denied', code: '42501' }, 403)))
  await assert.rejects(() => service.getActivityEntries(), error => error.message === 'Access denied')
})
