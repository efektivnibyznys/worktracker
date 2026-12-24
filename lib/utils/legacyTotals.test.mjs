import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { calculateStats } from './calculations.ts'
import * as charts from './chartData.ts'
import { calculateDashboardStats } from '../../features/billing/lib/dashboardIncome.ts'
import { calculateCustomInvoiceSubtotal } from '../../features/billing/lib/linkedInvoicePricing.ts'
import { createReportExport, DEFAULT_REPORT_COLUMN_IDS } from '../../features/reports/lib/reportExport.ts'
import { ClientService } from '../../features/time-tracking/services/clientService.ts'
import { EntryService } from '../../features/time-tracking/services/entryService.ts'
import { PhaseService } from '../../features/time-tracking/services/phaseService.ts'
import { ProjectService } from '../../features/time-tracking/services/projectService.ts'

// Entries saved before the activity catalog must keep every total to the last digit.
// The expected file was recorded from the code before the catalog. Never regenerate it to make a change pass.
const expectedPath = new URL('./legacyTotals.expected.json', import.meta.url)

const entry = (id, overrides) => ({
  id, user_id: 'user', client_id: 'client-1', phase_id: 'phase-1', project_id: 'project-1',
  start_time: '09:00:00', end_time: '10:00:00', description: 'Práce', created_at: '2026-01-01T00:00:00Z',
  billing_status: 'unbilled', invoice_id: null, activity_id: null, fixed_price: null, quantity: null, ...overrides,
})
const entries = [
  entry('1', { date: '2026-03-02', duration_minutes: 159, hourly_rate: 850 }),
  entry('2', { date: '2026-03-03', duration_minutes: 1, hourly_rate: 900, billing_status: 'billed' }),
  entry('3', { date: '2026-10-07', duration_minutes: 25, hourly_rate: 333.33, client_id: 'client-2', phase_id: null, project_id: null, billing_status: 'paid' }),
]
const clients = [{ id: 'client-1', name: 'První' }, { id: 'client-2', name: 'Druhý' }]
const tables = {
  entries,
  clients,
  phases: [{ id: 'phase-1', client_id: 'client-1', name: 'Realizace' }],
  projects: [{ id: 'project-1', client_id: 'client-1', name: 'Web' }],
}

// Applies the equality and range filters the services send, like PostgREST does.
const supabase = createClient('https://test.supabase.co', 'test-public-key', {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: async (url, init) => {
    const { pathname, searchParams } = new URL(url)
    const columns = searchParams.get('select')?.split(',').map(column => column.trim())
    const rows = tables[pathname.split('/').pop()]
      .filter(row => [...searchParams].every(([column, condition]) => {
        const [operator, ...rest] = condition.split('.')
        const value = rest.join('.')
        if (operator === 'eq') return row[column] === value
        if (operator === 'gte') return row[column] >= value
        if (operator === 'lte') return row[column] <= value
        return true
      }))
      .map(row => !columns || columns.includes('*') ? row : Object.fromEntries(columns.map(column => [column, row[column]])))
    const headers = new Headers(init.headers)
    const single = headers.get('accept')?.includes('vnd.pgrst.object')
    return new Response(init.method === 'HEAD' ? null : JSON.stringify(single ? rows[0] : rows), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Content-Range': `0-${rows.length}/${rows.length}` },
    })
  } },
})

async function collectTotals() {
  return JSON.parse(JSON.stringify({
    stats: calculateStats(entries),
    dashboard: calculateDashboardStats(entries, [], '2026-01-01', '2026-12-31'),
    report: createReportExport(entries, ['1', '2', '3'], DEFAULT_REPORT_COLUMN_IDS).stats,
    customInvoice: calculateCustomInvoiceSubtotal(entries),
    timeline: ['day', 'week', 'month'].map(group => charts.prepareTimelineData(entries, group, '2026-03-01', '2026-03-08')),
    distribution: ['client', 'phase'].map(group => charts.prepareDistributionData(entries, group)),
    billing: charts.prepareBillingStatusData(entries, []),
    monthlyHours: charts.prepareMonthlyHoursData(entries, 2026),
    topClients: charts.prepareTopClientsData(entries, clients, 8, []),
    monthlyRevenue: charts.prepareMonthlyRevenueData(entries, clients, 2026, 5, []),
    weekly: charts.prepareWeeklyActivityData(entries),
    averageRate: charts.prepareAverageRateData(entries, 2026, 850),
    client: await new ClientService(supabase).getWithStats('client-1'),
    clients: await new ClientService(supabase).getAllWithStats(),
    phase: await new PhaseService(supabase).getWithStats('phase-1'),
    phases: await new PhaseService(supabase).getByClientWithStats('client-1'),
    project: await new ProjectService(supabase).getWithStats('project-1'),
    projects: await new ProjectService(supabase).getByClientWithStats('client-1'),
    archive: await new EntryService(supabase).getYearlyStats(2026),
  }))
}

test('totals of entries saved before the activity catalog do not change', async () => {
  assert.deepEqual(await collectTotals(), JSON.parse(readFileSync(expectedPath, 'utf8')))
})
