'use client'

import { useId, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useActivities } from '../hooks/useActivities'
import { useEntryContext } from '../hooks/useEntryContext'
import { entryToLine, hasAgreedRate, toEntryInsert, validateLine, withActivity } from '../lib/activityPricing'
import { getSelectableActivities } from '../lib/activityStats'
import type { EntryInsert, EntryWithRelations } from '../types/entry.types'
import { EntryContextFields } from './EntryContextFields'
import { EntryLineRow } from './EntryLineRow'
import { LoadErrorNotice } from './LoadErrorNotice'

const NO_ACTIVITY = 'none'

interface EditEntryDialogProps {
  entry: EntryWithRelations | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (data: EntryInsert) => void | Promise<void>
  isLoading?: boolean
}

export function EditEntryDialog({ entry, open, onOpenChange, onSubmit, isLoading }: EditEntryDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Upravit záznam</DialogTitle>
        </DialogHeader>
        {entry && (
          <EditEntryForm
            key={entry.id}
            entry={entry}
            onCancel={() => onOpenChange(false)}
            onSubmit={onSubmit}
            isLoading={isLoading}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

interface EditEntryFormProps {
  entry: EntryWithRelations
  onCancel: () => void
  onSubmit: (data: EntryInsert) => void | Promise<void>
  isLoading?: boolean
}

function EditEntryForm({ entry, onCancel, onSubmit, isLoading }: EditEntryFormProps) {
  const activityFieldId = useId()
  const [clientId, setClientId] = useState(entry.client_id)
  const [projectId, setProjectId] = useState(entry.project_id)
  const [phaseId, setPhaseId] = useState(entry.phase_id)
  const [date, setDate] = useState(entry.date)
  const [line, setLine] = useState(() => entryToLine(entry))
  const { clients, projects, phases, rates, ratesReady, ratesError } = useEntryContext(clientId, projectId, phaseId)
  const { activities } = useActivities()

  const selectableActivities = getSelectableActivities(activities, entry.activity_id)
  // The saved rate is kept as a manual one, so agreed rates matter only after it is cleared.
  const needsRates = line.pricingType === 'hourly' && line.manualRate === null
  const canSave = Boolean(date) && validateLine(line) === null && (ratesReady || !needsRates)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!canSave) return
    await onSubmit(toEntryInsert(line, { userId: entry.user_id, clientId, projectId, phaseId, date, rates }))
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <EntryContextFields
        clients={clients}
        projects={projects}
        phases={phases}
        clientId={clientId}
        projectId={projectId}
        phaseId={phaseId}
        date={date}
        onClientChange={value => {
          setClientId(value)
          setProjectId(null)
          setPhaseId(null)
        }}
        onProjectChange={setProjectId}
        onPhaseChange={setPhaseId}
        onDateChange={setDate}
      />

      <div>
        <Label htmlFor={activityFieldId}>Činnost</Label>
        <Select
          value={line.activityId ?? NO_ACTIVITY}
          onValueChange={value => setLine(
            withActivity(line, selectableActivities.find(activity => activity.id === value) ?? null)
          )}
        >
          <SelectTrigger id={activityFieldId} className="mt-1">
            <SelectValue placeholder={entry.activity?.name} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_ACTIVITY}>Bez činnosti</SelectItem>
            {selectableActivities.map(activity => (
              <SelectItem key={activity.id} value={activity.id}>
                {activity.name}{activity.archived_at && ' (archivovaná)'}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <EntryLineRow
        line={line}
        rates={rates}
        showAgreedRateNotice={line.activityId !== entry.activity_id && hasAgreedRate(rates)}
        onChange={setLine}
      />

      {needsRates && ratesError && <LoadErrorNotice>Sazby se nepodařilo načíst.</LoadErrorNotice>}

      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isLoading}>
          Zrušit
        </Button>
        <Button type="submit" disabled={isLoading || !canSave}>
          {isLoading ? 'Ukládám...' : 'Uložit změny'}
        </Button>
      </DialogFooter>
    </form>
  )
}
