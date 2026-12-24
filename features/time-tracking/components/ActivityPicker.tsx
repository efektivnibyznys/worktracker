'use client'

import { useId, useMemo, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatCurrency } from '@/lib/utils/currency'
import { getTodayDate } from '@/lib/utils/date'
import { formatEntryDuration } from '@/lib/utils/time'
import { getSelectableActivities, rankActivities, searchActivities, searchHistory } from '../lib/activityStats'
import type { Activity, ActivityEntry } from '../types/activity.types'

interface ActivityPickerProps {
  activities: Activity[]
  entries: ActivityEntry[]
  clientId: string
  /** The price list failed to load, so an empty list does not mean there are no activities. */
  isUnavailable?: boolean
  onPick: (activity: Activity) => void
  onPickHistory: (entry: ActivityEntry) => void
  onCustom: (description: string) => void
}

type SearchProps = Omit<ActivityPickerProps, 'isUnavailable'> & { search: string }

const WRAP_STYLE = { height: 'auto', whiteSpace: 'normal' } as const

function ActivityButtons({ activities, onPick, label }: {
  activities: Activity[]
  onPick: (activity: Activity) => void
  label: string
}) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
      {activities.map(activity => (
        <Button
          key={activity.id}
          type="button"
          variant="outline"
          size="sm"
          className="py-2 text-left"
          style={WRAP_STYLE}
          onClick={() => onPick(activity)}
        >
          <span>{activity.name}</span>
          <span className="font-medium text-gray-600">
            {formatCurrency(activity.price)}{activity.pricing_type === 'hourly' && '/h'}
          </span>
        </Button>
      ))}
    </div>
  )
}

/** What Enter does: the first activity found, otherwise the typed text as its own entry. */
export function pickFirstResult({ search, activities, entries, onPick, onCustom }: Omit<SearchProps, 'onPickHistory'>) {
  const text = search.trim()
  if (!text) return
  const [first] = searchActivities(activities, text, entries)
  if (first) onPick(first)
  else onCustom(text)
}

export function ActivitySearchResults({
  search, activities, entries, clientId, onPick, onPickHistory, onCustom,
}: SearchProps) {
  const text = search.trim()
  const found = searchActivities(activities, text, entries)
  const history = searchHistory(entries, text, clientId)

  return (
    <div className="space-y-3">
      {found.length > 0 && <ActivityButtons activities={found} onPick={onPick} label="Nalezené činnosti" />}

      {history.length > 0 && (
        <div>
          <p className="text-sm text-gray-600">Z vašich záznamů</p>
          <ul className="mt-1 divide-y divide-gray-200 rounded-lg border border-gray-200 bg-white">
            {history.map(entry => (
              <li key={`${entry.date}-${entry.description}`}>
                <button
                  type="button"
                  className="flex w-full items-start justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-gray-50"
                  onClick={() => onPickHistory(entry)}
                >
                  <span>{entry.description}</span>
                  <span className="shrink-0 text-gray-600">naposledy {formatEntryDuration(entry.duration_minutes)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="py-2 text-left"
        style={WRAP_STYLE}
        onClick={() => onCustom(text)}
      >
        {`+ Zapsat „${text}“`}
      </Button>
    </div>
  )
}

export function ActivityPicker({
  activities, entries, clientId, isUnavailable, onPick, onPickHistory, onCustom,
}: ActivityPickerProps) {
  const searchId = useId()
  const [isCatalogOpen, setIsCatalogOpen] = useState(false)
  const [search, setSearch] = useState('')

  const suggested = useMemo(
    () => rankActivities(activities, entries, clientId, getTodayDate()),
    [activities, entries, clientId]
  )
  const catalog = isCatalogOpen ? getSelectableActivities(activities, null) : []
  const categories = [...new Set(catalog.map(activity => activity.category ?? ''))]

  // The next activity starts with an empty search.
  const andClear = <T,>(pick: (value: T) => void) => (value: T) => {
    pick(value)
    setSearch('')
  }
  const searchProps = {
    search, activities, entries, clientId,
    onPick: andClear(onPick), onPickHistory: andClear(onPickHistory), onCustom: andClear(onCustom),
  }

  return (
    <div className="space-y-3">
      <div>
        <Label htmlFor={searchId}>Co jste dělali?</Label>
        <Input
          id={searchId}
          type="search"
          value={search}
          autoComplete="off"
          placeholder="Začněte psát, např. sch nebo návrh"
          onChange={event => setSearch(event.target.value)}
          onKeyDown={event => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
            event.preventDefault()
            pickFirstResult(searchProps)
          }}
          className="mt-1 bg-white"
        />
      </div>

      {search.trim() ? <ActivitySearchResults {...searchProps} /> : (
        <>
          {suggested.length > 0 && <ActivityButtons activities={suggested} onPick={onPick} label="Nejčastější činnosti" />}
          {suggested.length === 0 && !isUnavailable && (
            <p className="text-sm text-gray-600">
              V ceníku zatím není žádná činnost.{' '}
              <Link href="/pricing" className="font-medium underline">Otevřít Ceník</Link>
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            {suggested.length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-expanded={isCatalogOpen}
                onClick={() => setIsCatalogOpen(!isCatalogOpen)}
              >
                Celý katalog
              </Button>
            )}
            <Button type="button" variant="ghost" size="sm" onClick={() => onCustom('')}>+ Vlastní zápis</Button>
          </div>

          {isCatalogOpen && (
            <div className="space-y-4 overflow-y-auto rounded-lg bg-gray-50 p-4" style={{ maxHeight: 384 }}>
              {categories.map(category => (
                <div key={category}>
                  <p className="mb-2 text-sm font-medium text-gray-600">{category || 'Bez kategorie'}</p>
                  <ActivityButtons
                    activities={catalog.filter(activity => (activity.category ?? '') === category)}
                    onPick={onPick}
                    label={category || 'Bez kategorie'}
                  />
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
