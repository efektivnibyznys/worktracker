'use client'

import { useId, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatCurrency } from '@/lib/utils/currency'
import { getTodayDate } from '@/lib/utils/date'
import { rankActivities, searchActivities } from '../lib/activityStats'
import type { Activity, ActivityEntry } from '../types/activity.types'

interface ActivityPickerProps {
  activities: Activity[]
  entries: ActivityEntry[]
  clientId: string
  /** The price list failed to load, so an empty list does not mean there are no activities. */
  isUnavailable?: boolean
  onPick: (activity: Activity) => void
  onCustom: () => void
}

function ActivityButton({ activity, onPick }: { activity: Activity; onPick: (activity: Activity) => void }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="py-2 text-left"
      style={{ height: 'auto', whiteSpace: 'normal' }}
      onClick={() => onPick(activity)}
    >
      <span>{activity.name}</span>
      <span className="font-medium text-gray-600">
        {formatCurrency(activity.price)}{activity.pricing_type === 'hourly' && '/h'}
      </span>
    </Button>
  )
}

export function ActivityPicker({ activities, entries, clientId, isUnavailable, onPick, onCustom }: ActivityPickerProps) {
  const searchId = useId()
  const [isCatalogOpen, setIsCatalogOpen] = useState(false)
  const [search, setSearch] = useState('')

  const suggested = rankActivities(activities, entries, clientId, getTodayDate())
  const found = isCatalogOpen ? searchActivities(activities, search) : []

  return (
    <div className="space-y-3">
      {suggested.length === 0 ? !isUnavailable && (
        <p className="text-sm text-gray-600">
          V ceníku zatím není žádná činnost.{' '}
          <Link href="/pricing" className="font-medium underline">Otevřít Ceník</Link>
        </p>
      ) : (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Nejčastější činnosti">
          {suggested.map(activity => <ActivityButton key={activity.id} activity={activity} onPick={onPick} />)}
        </div>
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
        <Button type="button" variant="ghost" size="sm" onClick={onCustom}>+ Vlastní zápis</Button>
      </div>

      {isCatalogOpen && (
        <div className="space-y-3 rounded-lg bg-gray-50 p-4">
          <div>
            <Label htmlFor={searchId}>Hledat činnost</Label>
            <Input
              id={searchId}
              type="search"
              value={search}
              onChange={event => setSearch(event.target.value)}
              className="mt-1 bg-white"
            />
          </div>
          <div className="flex flex-wrap gap-2 overflow-y-auto" style={{ maxHeight: 256 }}>
            {found.map(activity => <ActivityButton key={activity.id} activity={activity} onPick={onPick} />)}
            {found.length === 0 && <p className="text-sm text-gray-600">Nic neodpovídá hledání.</p>}
          </div>
        </div>
      )}
    </div>
  )
}
