import { getEntryAmount } from '@/lib/utils/calculations'
import type { Activity, ActivityEntry } from '../types/activity.types'

const SUGGESTED_ACTIVITIES = 8
const HISTORY_RESULTS = 5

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

const normalizeText = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
/** "e-mail" and "email" are the same word. */
const getWords = (text: string) => normalizeText(text).replace(/\be-(?=[a-z])/g, 'e').split(/[^a-z0-9]+/).filter(Boolean)

/** Czech endings differ ("šablona", "v šabloně"), so only the beginnings of longer words are compared. */
const getStems = (name: string) => getWords(name).filter(word => word.length > 2).map(word => word.slice(0, 5))

const startsAnyWord = (words: string[], start: string) => words.some(word => word.startsWith(start))

/** Entries older than the price list have no activity, so they count by the words of their description. */
function countUses(activities: Activity[], entries: ActivityEntry[]): Map<string, number> {
  const stems = activities.map(activity => ({ id: activity.id, stems: getStems(activity.name) }))
  const counts = new Map<string, number>()
  const add = (id: string) => counts.set(id, (counts.get(id) ?? 0) + 1)
  entries.forEach(entry => {
    if (entry.activity_id) return add(entry.activity_id)
    const words = getWords(entry.description)
    stems.forEach(item => {
      if (item.stems.length > 0 && item.stems.every(stem => startsAnyWord(words, stem))) add(item.id)
    })
  })
  return counts
}

/** Most used at the client in the last twelve months, then most used overall; catalog order without any use. */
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
  const atClient = countUses(selectable, recent.filter(entry => entry.client_id === clientId))
  const overall = countUses(selectable, recent)

  const used = selectable
    .filter(activity => overall.has(activity.id))
    .sort((a, b) =>
      (atClient.get(b.id) ?? 0) - (atClient.get(a.id) ?? 0) || overall.get(b.id)! - overall.get(a.id)!)
  return (used.length > 0 ? used : selectable).slice(0, limit)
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

/** The last letter of a longer word is left out, so "figma" also finds "ve Figmě". */
const getSearchStarts = (query: string) => getWords(query).map(word => word.length >= 5 ? word.slice(0, -1) : word)

const matchesWords = (text: string, starts: string[]) => {
  const words = getWords(text)
  return starts.every(start => startsAnyWord(words, start))
}

/** Matches at the beginning of words first, then letters inside a word; the most used ones lead both groups. */
export function searchActivities(activities: Activity[], query: string, entries: ActivityEntry[]): Activity[] {
  const selectable = getSelectableActivities(activities, null)
  const search = normalizeText(query)
  if (!search) return selectable

  const starts = getSearchStarts(query)
  const isWordMatch = (activity: Activity) => starts.length > 0 && matchesWords(activity.name, starts)
  const beginsWithSearch = (activity: Activity) => getWords(activity.name)[0]?.startsWith(starts[0] ?? search) ?? false
  const counts = countUses(selectable, entries)
  return selectable
    .filter(activity => isWordMatch(activity) || normalizeText(activity.name).includes(search))
    .sort((a, b) =>
      Number(isWordMatch(b)) - Number(isWordMatch(a))
      || (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0)
      || Number(beginsWithSearch(b)) - Number(beginsWithSearch(a)))
}

/** Earlier descriptions, each once: this client first, then the newest. Fixed prices belong to their activity. */
export function searchHistory(
  entries: ActivityEntry[],
  query: string,
  clientId: string,
  limit = HISTORY_RESULTS
): ActivityEntry[] {
  const starts = getSearchStarts(query)
  if (starts.length === 0) return []

  const found = new Map<string, ActivityEntry>()
  entries
    .filter(entry => entry.fixed_price === null && matchesWords(entry.description, starts))
    .sort((a, b) =>
      Number(b.client_id === clientId) - Number(a.client_id === clientId) || b.date.localeCompare(a.date))
    .forEach(entry => {
      const key = getWords(entry.description).join(' ')
      if (!found.has(key)) found.set(key, entry)
    })
  return [...found.values()].slice(0, limit)
}
