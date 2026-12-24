import { Database } from '@/types/database'
import { formatCurrency } from './currency'

type Entry = Database['public']['Tables']['entries']['Row']

export type PricedEntry = Pick<Entry, 'duration_minutes' | 'hourly_rate' | 'fixed_price'>

/**
 * Amount of one entry. The only place in the application that prices an entry;
 * create_linked_invoice applies the same rule in the database.
 */
export function getEntryAmount(entry: PricedEntry): number {
  return entry.fixed_price ?? (entry.duration_minutes / 60) * entry.hourly_rate
}

export function formatEntryRate(entry: PricedEntry): string {
  return entry.fixed_price != null ? 'pevná cena' : `${formatCurrency(entry.hourly_rate)}/h`
}

export interface Stats {
  hours: number
  minutes: number
  totalMinutes: number
  amount: number
  count: number
}

/**
 * Calculate statistics from entries
 * @param entries Array of time entries
 * @returns Statistics object with hours, minutes, amount, count
 */
export function calculateStats(entries: Entry[]): Stats {
  const totalMinutes = entries.reduce((sum, entry) => sum + entry.duration_minutes, 0)
  const amount = entries.reduce((sum, entry) => sum + getEntryAmount(entry), 0)

  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60

  return {
    hours,
    minutes,
    totalMinutes,
    amount,
    count: entries.length,
  }
}

/**
 * Determine hourly rate with priority: entry > project > phase > client > default
 */
export function determineHourlyRate(
  entryRate: number | null,
  projectRate: number | null,
  phaseRate: number | null,
  clientRate: number | null,
  defaultRate: number
): number {
  return entryRate ?? projectRate ?? phaseRate ?? clientRate ?? defaultRate
}
