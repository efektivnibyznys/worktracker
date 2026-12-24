import { getEntryAmount } from '@/lib/utils/calculations'
import type { Activity, ActivityEntry } from '../types/activity.types'

const SUGGESTED_ACTIVITIES = 6

export interface ActivitySummary {
  usedCount: number
  averageMinutes: number | null
  revenuePerHour: number | null
}

export function compareActivities(a: Activity, b: Activity): number {
  return (a.category ?? '').localeCompare(b.category ?? '', 'cs') || a.name.localeCompare(b.name, 'cs')
}

export function getSelectableActivities(activities: Activity[], currentId: string | null): Activity[] {
  return activities
    .filter(activity => !activity.archived_at || activity.id === currentId)
    .sort(compareActivities)
}

/** Most used at the client in the last twelve months, then most used overall, then catalog order. */
export function rankActivities(
  activities: Activity[],
  entries: ActivityEntry[],
  clientId: string,
  today: string,
  limit = SUGGESTED_ACTIVITIES
): Activity[] {
  const since = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`
  const selectable = getSelectableActivities(activities, null)
  const recent = entries.filter(entry => entry.date >= since)

  for (const source of [recent.filter(entry => entry.client_id === clientId), recent]) {
    const counts = new Map<string, number>()
    source.forEach(({ activity_id }) => {
      if (activity_id) counts.set(activity_id, (counts.get(activity_id) ?? 0) + 1)
    })
    const ranked = selectable
      .filter(activity => counts.has(activity.id))
      .sort((a, b) => counts.get(b.id)! - counts.get(a.id)!)
    if (ranked.length > 0) return ranked.slice(0, limit)
  }
  return selectable.slice(0, limit)
}

/** Entries without measured time count as used, but do not affect the averages. */
export function summarizeActivities(entries: ActivityEntry[]): Map<string, ActivitySummary> {
  const totals = new Map<string, { used: number; minutes: number; pieces: number; amount: number }>()
  entries.forEach(entry => {
    if (!entry.activity_id) return
    const total = totals.get(entry.activity_id) ?? { used: 0, minutes: 0, pieces: 0, amount: 0 }
    total.used += 1
    if (entry.duration_minutes > 0) {
      total.minutes += entry.duration_minutes
      total.pieces += entry.quantity ?? 1
      total.amount += getEntryAmount(entry)
    }
    totals.set(entry.activity_id, total)
  })
  return new Map([...totals].map(([id, total]) => [id, {
    usedCount: total.used,
    averageMinutes: total.minutes > 0 ? Math.round(total.minutes / total.pieces) : null,
    revenuePerHour: total.minutes > 0 ? Math.round(total.amount / (total.minutes / 60)) : null,
  }]))
}

const normalizeSearch = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

export function searchActivities(activities: Activity[], query: string): Activity[] {
  const search = normalizeSearch(query)
  return getSelectableActivities(activities, null).filter(activity => normalizeSearch(activity.name).includes(search))
}
