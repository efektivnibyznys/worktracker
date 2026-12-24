import { getEntryAmount } from '@/lib/utils/calculations'
import { calculateDuration } from '@/lib/utils/time'
import type { Activity } from '../types/activity.types'
import type { Entry, EntryInsert } from '../types/entry.types'

export type RateSource = 'manual' | 'project' | 'phase' | 'client' | 'activity' | 'default'

export interface AgreedRates {
  project: number | null
  phase: number | null
  client: number | null
  fallback: number
}

/** One line of the entry form. Prices are resolved on demand, so a client change reprices it. */
export interface EntryLine {
  /** Id of the saved entry. */
  key: string
  activityId: string | null
  pricingType: 'hourly' | 'fixed'
  description: string
  timeMode: 'minutes' | 'range'
  minutes: number | null
  startTime: string
  endTime: string
  manualRate: number | null
  activityRate: number | null
  unitPrice: number | null
  quantity: number
}

export interface EntryContext {
  userId: string
  clientId: string
  projectId: string | null
  phaseId: string | null
  date: string
  rates: AgreedRates
}

/** Zero at a project, phase or client means "not filled in"; a manual zero is a real price. */
export function resolveHourlyRate(line: EntryLine, rates: AgreedRates): { rate: number; source: RateSource } {
  if (line.manualRate !== null) return { rate: line.manualRate, source: 'manual' }
  if (rates.project) return { rate: rates.project, source: 'project' }
  if (rates.phase) return { rate: rates.phase, source: 'phase' }
  if (rates.client) return { rate: rates.client, source: 'client' }
  if (line.activityRate !== null) return { rate: line.activityRate, source: 'activity' }
  return { rate: rates.fallback, source: 'default' }
}

export function hasAgreedRate(rates: AgreedRates): boolean {
  return Boolean(rates.project || rates.phase || rates.client)
}

export function createCustomLine(key: string): EntryLine {
  return {
    key,
    activityId: null,
    pricingType: 'hourly',
    description: '',
    timeMode: 'range',
    minutes: null,
    startTime: '',
    endTime: '',
    manualRate: null,
    activityRate: null,
    unitPrice: null,
    quantity: 1,
  }
}

export function createActivityLine(activity: Activity, key: string): EntryLine {
  const isFixed = activity.pricing_type === 'fixed'
  return {
    ...createCustomLine(key),
    activityId: activity.id,
    pricingType: activity.pricing_type,
    description: activity.invoice_description?.trim() || activity.name,
    timeMode: 'minutes',
    // Planned time of fixed-price work must not be saved as measured time.
    minutes: isFixed ? null : activity.default_minutes,
    activityRate: isFixed ? null : activity.price,
    unitPrice: isFixed ? activity.price : null,
  }
}

/** Repeats earlier work. Time stays empty and the rate is today's, so nothing old is charged by mistake. */
export function createHistoryLine(
  entry: Pick<Entry, 'activity_id' | 'description'>,
  activities: Activity[],
  key: string
): EntryLine {
  const activity = activities.find(item => item.id === entry.activity_id && !item.archived_at)
  const line = activity ? createActivityLine(activity, key) : createCustomLine(key)
  return { ...line, description: entry.description, timeMode: 'minutes', minutes: null }
}

export function withQuantity(line: EntryLine, quantity: number): EntryLine {
  const description = line.description.replace(/^\d+× /, '')
  return { ...line, quantity, description: quantity > 1 ? `${quantity}× ${description}` : description }
}

/** Reprices a line by another activity, or by time only, and keeps the time already entered. */
export function withActivity(line: EntryLine, activity: Activity | null): EntryLine {
  const next: EntryLine = activity
    ? createActivityLine(activity, line.key)
    : { ...createCustomLine(line.key), description: withQuantity(line, 1).description }
  if (!line.minutes && !line.startTime && !line.endTime) return next
  return { ...next, timeMode: line.timeMode, minutes: line.minutes, startTime: line.startTime, endTime: line.endTime }
}

export function getLineMinutes(line: EntryLine): number {
  if (line.timeMode === 'minutes') return line.minutes ?? 0
  return line.startTime && line.endTime ? calculateDuration(line.startTime, line.endTime) : 0
}

function getLinePrice(line: EntryLine, rates: AgreedRates) {
  return line.pricingType === 'fixed'
    ? { hourly_rate: 0, fixed_price: Math.round(line.quantity * (line.unitPrice ?? 0) * 100) / 100 }
    : { hourly_rate: resolveHourlyRate(line, rates).rate, fixed_price: null }
}

export function getLineAmount(line: EntryLine, rates: AgreedRates): number {
  return getEntryAmount({ duration_minutes: getLineMinutes(line), ...getLinePrice(line, rates) })
}

export function validateLine(line: EntryLine): string | null {
  if (!line.description.trim()) return 'Popis je povinný'

  const isFixed = line.pricingType === 'fixed'
  const isTimeEmpty = line.timeMode === 'minutes' ? line.minutes === null : !line.startTime && !line.endTime
  if (isTimeEmpty) {
    if (!isFixed) return 'Zadejte čas'
  } else if (line.timeMode === 'range') {
    if (!line.startTime || !line.endTime) return 'Zadejte čas'
    if (getLineMinutes(line) <= 0) return 'Čas do musí být později než čas od'
  } else if (!Number.isInteger(line.minutes) || line.minutes! < 1 || line.minutes! > 1440) {
    return 'Zadejte celé minuty od 1 do 1440'
  }

  const price = isFixed ? line.unitPrice : line.manualRate ?? 0
  if (price === null || !(price >= 0)) return 'Zadejte cenu 0 Kč nebo vyšší'
  if (isFixed && (!Number.isInteger(line.quantity) || line.quantity < 1)) return 'Počet musí být celé číslo od 1'
  return null
}

export function toEntryInsert(line: EntryLine, context: EntryContext): EntryInsert {
  const hasRange = line.timeMode === 'range' && line.startTime !== '' && line.endTime !== ''
  return {
    user_id: context.userId,
    client_id: context.clientId,
    project_id: context.projectId,
    phase_id: context.phaseId,
    date: context.date,
    start_time: hasRange ? line.startTime : null,
    end_time: hasRange ? line.endTime : null,
    duration_minutes: getLineMinutes(line),
    description: line.description,
    activity_id: line.activityId,
    ...getLinePrice(line, context.rates),
    quantity: line.pricingType === 'fixed' ? line.quantity : null,
  }
}

/** Keeps the saved price as a manual one, so opening an entry never reprices it. */
export function entryToLine(entry: Entry): EntryLine {
  const isFixed = entry.fixed_price !== null
  const quantity = entry.quantity ?? 1
  return {
    key: entry.id,
    activityId: entry.activity_id,
    pricingType: isFixed ? 'fixed' : 'hourly',
    description: entry.description,
    timeMode: entry.start_time ? 'range' : 'minutes',
    minutes: entry.start_time ? null : entry.duration_minutes || null,
    startTime: entry.start_time ?? '',
    endTime: entry.end_time ?? '',
    manualRate: isFixed ? null : entry.hourly_rate,
    activityRate: null,
    unitPrice: isFixed ? entry.fixed_price! / quantity : null,
    quantity,
  }
}

/** Reason why the form cannot be saved yet, or null when it can. */
export function getSaveBlocker(state: { clientId: string; lines: EntryLine[]; ratesReady: boolean }): string | null {
  if (!state.clientId) return 'Vyberte klienta'
  if (!state.ratesReady) return 'Načítám sazby…'
  if (state.lines.length === 0) return 'Přidejte činnost'
  return state.lines.map(validateLine).find(error => error !== null) ?? null
}

export function saveLabel(count: number): string {
  if (count === 1) return 'Uložit 1 záznam'
  return `Uložit ${count} ${count >= 2 && count <= 4 ? 'záznamy' : 'záznamů'}`
}

/** Saves all lines at once and returns those that should stay in the form. */
export async function saveLines(
  lines: EntryLine[],
  context: EntryContext,
  onSubmit: (rows: EntryInsert[]) => Promise<void>
): Promise<EntryLine[]> {
  try {
    await onSubmit(lines.map(line => ({ id: line.key, ...toEntryInsert(line, context) })))
    return []
  } catch {
    // The caller has already told the user; keep the lines for another attempt.
    return lines
  }
}
