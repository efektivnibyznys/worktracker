'use client'

import { useState, useMemo, useCallback } from 'react'
import { toast } from 'sonner'
import { logger } from '@/lib/utils/logger'
import { EntryComposer } from '@/features/time-tracking/components/EntryComposer'
import { useDashboardEntries } from '@/features/time-tracking/hooks/useEntries'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { formatCurrency } from '@/lib/utils/currency'
import { formatEntryRate, getEntryAmount } from '@/lib/utils/calculations'
import { formatEntryDuration, formatTime, formatTimeRange } from '@/lib/utils/time'
import { formatDate } from '@/lib/utils/date'
import { calculateDashboardStats, getDashboardPeriodRanges, getDashboardYears } from '@/features/billing/lib/dashboardIncome'
import { useDashboardInvoices } from '@/features/billing/hooks/useDashboardInvoices'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useEntries } from '@/features/time-tracking/hooks/useEntries'
import { useClients } from '@/features/time-tracking/hooks/useClients'
import { usePhases } from '@/features/time-tracking/hooks/usePhases'
import { EntryFilters, EntryInsert } from '@/features/time-tracking/types/entry.types'
import { usePageMetadata } from '@/lib/hooks/usePageMetadata'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { BillingStatusChart } from '@/features/time-tracking/components/charts/BillingStatusChart'
import { MonthlyHoursChart } from '@/features/time-tracking/components/charts/MonthlyHoursChart'
import { TopClientsChart } from '@/features/time-tracking/components/charts/TopClientsChart'
import { MonthlyRevenueChart } from '@/features/time-tracking/components/charts/MonthlyRevenueChart'
import { WeeklyActivityChart } from '@/features/time-tracking/components/charts/WeeklyActivityChart'
import { AverageRateChart } from '@/features/time-tracking/components/charts/AverageRateChart'
import { YearSelector } from '@/features/time-tracking/components/YearSelector'
import { ArchiveSection } from '@/features/time-tracking/components/ArchiveSection'
import {
  prepareBillingStatusData,
  prepareMonthlyHoursData,
  prepareTopClientsData,
  prepareMonthlyRevenueData,
  prepareWeeklyActivityData,
  prepareAverageRateData,
} from '@/lib/utils/chartData'
import { useSettings } from '@/features/time-tracking/hooks/useSettings'
import { loadDraft } from '@/features/time-tracking/lib/entryDraft'
import { useAuthStore } from '@/lib/stores/authStore'

export default function DashboardPage() {
  usePageMetadata({
    title: 'Dashboard | Work Tracker',
    description: 'Přehled odpracované doby a rychlé přidání záznamu'
  })

  const { user } = useAuthStore()
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear())
  const { yearEntries, weekEntries, isCurrentYear, isLoading: entriesLoading, error: entriesError } = useDashboardEntries(selectedYear)
  const { invoices: dashboardInvoices, isLoading: invoicesLoading, error: invoicesError } = useDashboardInvoices()
  const yearInvoices = useMemo(() => dashboardInvoices.filter(invoice => invoice.issue_date.startsWith(`${selectedYear}-`)), [dashboardInvoices, selectedYear])
  const financialLoading = entriesLoading || invoicesLoading
  const financialError = entriesError || invoicesError
  const showAmount = (amount: number) => financialError ? 'Nedostupné' : financialLoading ? 'Načítání…' : formatCurrency(amount)
  const invoiceYears = useMemo(() => getDashboardYears([], dashboardInvoices, new Date().getFullYear()), [dashboardInvoices])
  const { settings } = useSettings()

  const [filters, setFilters] = useState<EntryFilters>({})
  const [selectedClientId, setSelectedClientId] = useState<string>('')
  const [deletingId, setDeletingId] = useState<string | null>(null)
  // Unsaved lines restored after a lost session must be visible.
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(() => loadDraft(user?.id) !== null)
  const [isEntriesListOpen, setIsEntriesListOpen] = useState(false)

  const { clients } = useClients()
  const { phases } = usePhases(selectedClientId)

  const entriesFilters = useMemo(() => ({
    ...filters,
    year: selectedYear
  }), [filters, selectedYear])

  const { entries, createEntries, deleteEntry } = useEntries(entriesFilters)

  const ranges = getDashboardPeriodRanges(selectedYear)
  const todayStats = calculateDashboardStats(yearEntries, yearInvoices, ...ranges.today)
  const weekStats = calculateDashboardStats(weekEntries, dashboardInvoices, ...ranges.week)
  const monthStats = calculateDashboardStats(yearEntries, yearInvoices, ...ranges.month)
  const yearStats = useMemo(() => calculateDashboardStats(yearEntries, yearInvoices, `${selectedYear}-01-01`, `${selectedYear}-12-31`), [yearEntries, yearInvoices, selectedYear])

  // Calculate totals for filtered entries
  const totalMinutes = useMemo(
    () => entries.reduce((sum, e) => sum + e.duration_minutes, 0),
    [entries]
  )
  const totalAmount = useMemo(
    () => entries.reduce((sum, e) => sum + getEntryAmount(e), 0),
    [entries]
  )

  // Prepare chart data - vždy pro celý rok (ne pro filtrované entries)
  const billingStatusData = useMemo(
    () => prepareBillingStatusData(yearEntries, yearInvoices),
    [yearEntries, yearInvoices]
  )

  const monthlyHoursData = useMemo(
    () => prepareMonthlyHoursData(yearEntries, selectedYear),
    [yearEntries, selectedYear]
  )

  const topClientsData = useMemo(
    () => prepareTopClientsData(yearEntries, clients, 8, yearInvoices),
    [yearEntries, clients, yearInvoices]
  )

  const monthlyRevenueData = useMemo(
    () => prepareMonthlyRevenueData(yearEntries, clients, selectedYear, 5, yearInvoices),
    [yearEntries, clients, selectedYear, yearInvoices]
  )

  const weeklyActivityData = useMemo(
    () => prepareWeeklyActivityData(yearEntries),
    [yearEntries]
  )

  const averageRateData = useMemo(
    () => prepareAverageRateData(yearEntries, selectedYear, settings?.default_hourly_rate),
    [yearEntries, selectedYear, settings]
  )

  const handleQuickAdd = useCallback(async (rows: EntryInsert[]) => {
    try {
      await createEntries.mutateAsync(rows)
      toast.success(rows.length === 1 ? 'Záznam byl uložen' : 'Záznamy byly uloženy')
    } catch (error) {
      toast.error('Uložení se nepodařilo. Zkuste to znovu.')
      logger.error('Failed to create time entries', error, {
        component: 'Dashboard',
        action: 'handleQuickAdd',
      })
      throw error
    }
  }, [createEntries])

  const handleFilterChange = useCallback((key: keyof EntryFilters, value: string) => {
    // Validace, že dateFrom/dateTo jsou v rámci selectedYear
    if (key === 'dateFrom' || key === 'dateTo') {
      const date = new Date(value)
      if (!isNaN(date.getTime()) && date.getFullYear() !== selectedYear) {
        toast.warning('Datum musí být v rámci vybraného roku')
        return
      }
    }

    setFilters(prev => ({
      ...prev,
      [key]: value || undefined,
    }))

    if (key === 'clientId') {
      setSelectedClientId(value)
      // Reset phase filter when client changes
      setFilters(prev => ({ ...prev, phaseId: undefined }))
    }
  }, [])

  const clearFilters = useCallback(() => {
    setFilters({})
    setSelectedClientId('')
  }, [])

  const handleDelete = useCallback(async (id: string) => {
    if (!confirm('Opravdu chcete smazat tento záznam?')) {
      return
    }
    setDeletingId(id)
    try {
      await deleteEntry.mutateAsync(id)
      toast.success('Záznam byl úspěšně smazán')
    } catch (error) {
      toast.error('Nepodařilo se smazat záznam')
      logger.error('Failed to delete entry', error, {
        component: 'Dashboard',
        action: 'handleDelete',
        metadata: { entryId: id },
      })
    } finally {
      setDeletingId(null)
    }
  }, [deleteEntry])

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-3xl md:text-4xl font-bold">
          Dashboard
        </h2>
        <YearSelector value={selectedYear} onChange={setSelectedYear} additionalYears={invoiceYears} />
      </div>

      {/* Quick Add Form */}
      <Card className="bg-white p-8 shadow-md hover:shadow-lg transition-shadow duration-200">
        <CardHeader
          className="cursor-pointer p-0 mb-6"
          onClick={() => setIsQuickAddOpen(!isQuickAddOpen)}
        >
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-2xl font-bold">Rychlé přidání záznamu</CardTitle>
              <CardDescription className="text-gray-700 mt-1">
                Přidejte nový záznam odpracované doby
              </CardDescription>
            </div>
            {isQuickAddOpen ? (
              <ChevronUp className="h-5 w-5 text-gray-700" />
            ) : (
              <ChevronDown className="h-5 w-5 text-gray-700" />
            )}
          </div>
        </CardHeader>
        {/* Hidden instead of unmounted, so collapsing the card keeps unsaved lines. */}
        <CardContent className={isQuickAddOpen ? 'p-0' : 'hidden'}>
          <EntryComposer onSubmit={handleQuickAdd} />
        </CardContent>
      </Card>

      <p className="text-sm text-gray-600">
        Částky zahrnují hodnotu časových záznamů a nestornovaných samostatných faktur včetně konceptů, bez DPH.
        Samostatné faktury se počítají podle data vystavení. Hodiny a počet záznamů vycházejí z odpracované doby.
      </p>
      {financialError && <p role="alert" className="text-red-600">Finanční přehled se nepodařilo načíst. Obnovte stránku a zkuste to znovu.</p>}

      {/* Stats Cards */}
      <div className="grid gap-8 md:grid-cols-4">
        {isCurrentYear && (
          <>
            <Card className="bg-white p-6 shadow-md hover:shadow-lg transition-shadow duration-200">
              <CardHeader className="p-0 mb-4">
                <CardDescription className="text-sm text-gray-600 font-medium">Dnes</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <div className="text-3xl font-bold">
                  {formatTime(todayStats.totalMinutes)}
                </div>
                <p className="text-lg text-gray-700 mt-2">
                  {showAmount(todayStats.amount)}
                </p>
                <p className="text-sm text-gray-600 mt-1">
                  {todayStats.count} záznamů • {todayStats.invoiceCount} samostatných faktur
                </p>
              </CardContent>
            </Card>

            <Card className="bg-white p-6 shadow-md hover:shadow-lg transition-shadow duration-200">
              <CardHeader className="p-0 mb-4">
                <CardDescription className="text-sm text-gray-600 font-medium">Tento týden</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <div className="text-3xl font-bold">
                  {formatTime(weekStats.totalMinutes)}
                </div>
                <p className="text-lg text-gray-700 mt-2">
                  {showAmount(weekStats.amount)}
                </p>
                <p className="text-sm text-gray-600 mt-1">
                  {weekStats.count} záznamů • {weekStats.invoiceCount} samostatných faktur
                </p>
              </CardContent>
            </Card>

            <Card className="bg-white p-6 shadow-md hover:shadow-lg transition-shadow duration-200">
              <CardHeader className="p-0 mb-4">
                <CardDescription className="text-sm text-gray-600 font-medium">Tento měsíc</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <div className="text-3xl font-bold">
                  {formatTime(monthStats.totalMinutes)}
                </div>
                <p className="text-lg text-gray-700 mt-2">
                  {showAmount(monthStats.amount)}
                </p>
                <p className="text-sm text-gray-600 mt-1">
                  {monthStats.count} záznamů • {monthStats.invoiceCount} samostatných faktur
                </p>
              </CardContent>
            </Card>
          </>
        )}

        <Card className="bg-white p-6 shadow-md hover:shadow-lg transition-shadow duration-200">
          <CardHeader className="p-0 mb-4">
            <CardDescription className="text-sm text-gray-600 font-medium">Rok {selectedYear}</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="text-3xl font-bold">
              {formatTime(yearStats.totalMinutes)}
            </div>
            <p className="text-lg text-gray-700 mt-2">
              {showAmount(yearStats.amount)}
            </p>
            <p className="text-sm text-gray-600 mt-1">
              {yearStats.count} záznamů • {yearStats.invoiceCount} samostatných faktur
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Charts Section - New Layout */}
      <div className="space-y-8">
        {/* Billing Status - Full Width */}
        {!financialLoading && !financialError && <BillingStatusChart data={billingStatusData} />}

        {/* Monthly Hours + Top Clients - 2 columns */}
        <div className="grid gap-8 md:grid-cols-2">
          <MonthlyHoursChart data={monthlyHoursData} year={selectedYear} />
          {!financialLoading && !financialError && <TopClientsChart data={topClientsData} year={selectedYear} />}
        </div>

        {/* Monthly Revenue + Weekly Activity - 2 columns */}
        <div className="grid gap-8 md:grid-cols-2">
          {!financialLoading && !financialError && <MonthlyRevenueChart
            data={monthlyRevenueData.data}
            clientKeys={monthlyRevenueData.clientKeys}
            year={selectedYear}
          />}
          <WeeklyActivityChart data={weeklyActivityData} />
        </div>

        {/* Average Rate - Full Width */}
        <AverageRateChart
          data={averageRateData.data}
          defaultRate={averageRateData.defaultRate}
          year={selectedYear}
        />
      </div>

      {/* Entries List with Filters */}
      <Card className="bg-white p-8 shadow-md hover:shadow-lg transition-shadow duration-200">
        <CardHeader
          className="cursor-pointer p-0 mb-6"
          onClick={() => setIsEntriesListOpen(!isEntriesListOpen)}
        >
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-2xl font-bold">Seznam záznamů ({entries.length})</CardTitle>
              <CardDescription className="text-gray-700 mt-1">
                Filtrujte a procházejte všechny záznamy
              </CardDescription>
            </div>
            {isEntriesListOpen ? (
              <ChevronUp className="h-5 w-5 text-gray-700" />
            ) : (
              <ChevronDown className="h-5 w-5 text-gray-700" />
            )}
          </div>
        </CardHeader>
        {isEntriesListOpen && (
          <CardContent className="p-0 space-y-6">
            {/* Filters Section */}
            <div className="border border-border rounded-lg p-6 bg-gray-50">
              <h3 className="text-lg font-semibold mb-4">Filtry</h3>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div>
                  <Label htmlFor="client">Klient</Label>
                  <Select
                    value={filters.clientId || 'all'}
                    onValueChange={(value) => handleFilterChange('clientId', value === 'all' ? '' : value)}
                  >
                    <SelectTrigger className="mt-1">
                      <SelectValue placeholder="Všichni klienti" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Všichni klienti</SelectItem>
                      {clients.map((client) => (
                        <SelectItem key={client.id} value={client.id}>
                          {client.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label htmlFor="phase">Fáze</Label>
                  <Select
                    value={filters.phaseId || 'all'}
                    onValueChange={(value) => handleFilterChange('phaseId', value === 'all' ? '' : value)}
                    disabled={!selectedClientId || phases.length === 0}
                  >
                    <SelectTrigger className="mt-1">
                      <SelectValue placeholder={!selectedClientId ? "Nejprve vyberte klienta" : "Všechny fáze"} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Všechny fáze</SelectItem>
                      {phases.map((phase) => (
                        <SelectItem key={phase.id} value={phase.id}>
                          {phase.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label htmlFor="dateFrom">Od data</Label>
                  <Input
                    id="dateFrom"
                    type="date"
                    value={filters.dateFrom || ''}
                    onChange={(e) => handleFilterChange('dateFrom', e.target.value)}
                    className="mt-1"
                  />
                </div>

                <div>
                  <Label htmlFor="dateTo">Do data</Label>
                  <Input
                    id="dateTo"
                    type="date"
                    value={filters.dateTo || ''}
                    onChange={(e) => handleFilterChange('dateTo', e.target.value)}
                    className="mt-1"
                  />
                </div>
              </div>

              {(filters.clientId || filters.phaseId || filters.dateFrom || filters.dateTo) && (
                <div className="mt-4">
                  <Button variant="outline" size="sm" onClick={clearFilters}>
                    Vymazat filtry
                  </Button>
                </div>
              )}

              {/* Summary for Filtered Entries */}
              {entries.length > 0 && (
                <div className="grid gap-4 md:grid-cols-3 mt-6 pt-6 border-t border-border">
                  <div className="text-center">
                    <div className="text-sm text-gray-600 font-medium mb-1">Celkem hodin</div>
                    <div className="text-2xl font-bold">
                      {formatTime(totalMinutes)}
                    </div>
                  </div>
                  <div className="text-center">
                    <div className="text-sm text-gray-600 font-medium mb-1">Celková částka</div>
                    <div className="text-2xl font-bold">
                      {formatCurrency(totalAmount)}
                    </div>
                  </div>
                  <div className="text-center">
                    <div className="text-sm text-gray-600 font-medium mb-1">Počet záznamů</div>
                    <div className="text-2xl font-bold">
                      {entries.length}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Entries List */}
            {entries.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-gray-600">
                  {Object.keys(filters).length > 0
                    ? 'Žádné záznamy pro vybrané filtry'
                    : 'Zatím nemáte žádné záznamy práce'}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {entries.map((entry) => (
                  <Card key={entry.id} className="bg-gray-50 p-6 shadow-md hover:shadow-lg transition-shadow duration-200">
                    <CardContent className="p-0">
                      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="font-semibold text-lg">
                              {entry.client?.name || 'Neznámý klient'}
                            </span>
                            {entry.phase && (
                              <Badge variant="secondary">{entry.phase.name}</Badge>
                            )}
                          </div>
                          <p className="text-gray-700 mb-2">{entry.description}</p>
                          <div className="flex flex-wrap gap-4 text-sm text-gray-600">
                            <span>📅 {formatDate(entry.date)}</span>
                            {entry.start_time && <span>🕐 {formatTimeRange(entry.start_time, entry.end_time)}</span>}
                            {entry.duration_minutes > 0 && <span>⏱️ {formatEntryDuration(entry.duration_minutes)}</span>}
                            <span>💰 {formatEntryRate(entry)}</span>
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-2">
                          <div className="text-2xl font-bold text-gray-900">
                            {formatCurrency(getEntryAmount(entry))}
                          </div>
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-red-600 hover:text-red-700"
                            onClick={() => handleDelete(entry.id)}
                            disabled={deletingId === entry.id}
                          >
                            {deletingId === entry.id ? 'Mazání...' : 'Smazat'}
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </CardContent>
        )}
      </Card>

      <ArchiveSection onYearSelect={setSelectedYear} invoices={dashboardInvoices} financialUnavailable={financialLoading || !!financialError} />
    </div>
  )
}
