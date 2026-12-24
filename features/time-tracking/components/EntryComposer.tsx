'use client'

import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/lib/stores/authStore'
import { formatCurrency } from '@/lib/utils/currency'
import { getTodayDate } from '@/lib/utils/date'
import { useActivities } from '../hooks/useActivities'
import { useEntryContext, type RelationChoice } from '../hooks/useEntryContext'
import {
  createActivityLine,
  createCustomLine,
  createHistoryLine,
  getLineAmount,
  getSaveBlocker,
  hasAgreedRate,
  saveLabel,
  saveLines,
  validateLine,
  type EntryLine,
} from '../lib/activityPricing'
import { clearDraft, loadDraft, storeDraft } from '../lib/entryDraft'
import type { EntryInsert } from '../types/entry.types'
import { ActivityPicker } from './ActivityPicker'
import { EntryContextFields } from './EntryContextFields'
import { EntryLineRow } from './EntryLineRow'
import { LoadErrorNotice } from './LoadErrorNotice'

interface EntryComposerProps {
  /** Must reject when saving fails, so the lines stay in the form. */
  onSubmit: (rows: EntryInsert[]) => Promise<void>
}

export function EntryComposer({ onSubmit }: EntryComposerProps) {
  const { user } = useAuthStore()
  const userId = user?.id
  const { activities, activityEntries, isLoading, error: activitiesError } = useActivities()
  const [draft] = useState(() => loadDraft(userId))
  const [clientId, setClientId] = useState(draft?.clientId ?? '')
  const [projectChoice, setProjectChoice] = useState<RelationChoice>(draft?.projectChoice)
  const [phaseChoice, setPhaseChoice] = useState<RelationChoice>(draft?.phaseChoice)
  const [date, setDate] = useState(() => draft?.date ?? getTodayDate())
  const [lines, setLines] = useState<EntryLine[]>(draft?.lines ?? [])
  const [isSaving, setIsSaving] = useState(false)
  // State disables the form on the next render; the ref stops a second click before that.
  const isSubmitting = useRef(false)

  useEffect(() => {
    if (userId) storeDraft(userId, { clientId, projectChoice, phaseChoice, date, lines })
  }, [userId, clientId, projectChoice, phaseChoice, date, lines])

  const { clients, projects, phases, projectId, phaseId, rates, ratesReady, ratesError } =
    useEntryContext(clientId, projectChoice, phaseChoice)

  const blocker = date ? getSaveBlocker({ clientId, lines, ratesReady }) : 'Datum je povinné'
  // A line already shows its own error.
  const isLineError = lines.some(line => validateLine(line) === blocker)
  const total = lines.reduce((sum, line) => sum + getLineAmount(line, rates), 0)

  // Becomes the entry id, so saving again after a lost response cannot store the line twice.
  const createKey = () => crypto.randomUUID()
  const addLine = (line: EntryLine) => setLines(current => [...current, line])

  const handleSave = async () => {
    if (blocker || isSubmitting.current || !userId) return
    isSubmitting.current = true
    setIsSaving(true)
    const remaining = await saveLines(lines, { userId, clientId, projectId, phaseId, date, rates }, onSubmit)
    // Done here as well, because the form may already be gone.
    if (remaining.length === 0) clearDraft(userId)
    setLines(remaining)
    isSubmitting.current = false
    setIsSaving(false)
  }

  return (
    <fieldset disabled={isSaving} className="min-w-0 space-y-6">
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
          setProjectChoice(undefined)
          setPhaseChoice(undefined)
        }}
        onProjectChange={setProjectChoice}
        onPhaseChange={setPhaseChoice}
        onDateChange={setDate}
      />

      {isLoading ? (
        <p className="text-sm text-gray-600">Načítám ceník…</p>
      ) : (
        <>
          {activitiesError && (
            <LoadErrorNotice>Ceník se nepodařilo načíst.</LoadErrorNotice>
          )}
          <ActivityPicker
            activities={activities}
            entries={activityEntries}
            clientId={clientId}
            isUnavailable={Boolean(activitiesError)}
            onPick={activity => addLine(createActivityLine(activity, createKey()))}
            onPickHistory={entry => addLine(createHistoryLine(entry, activities, createKey()))}
            onCustom={description => addLine({ ...createCustomLine(createKey()), description })}
          />
        </>
      )}

      {lines.length > 0 && (
        <>
          <div className="space-y-3">
            {lines.map(line => (
              <EntryLineRow
                key={line.key}
                line={line}
                rates={rates}
                showAgreedRateNotice={hasAgreedRate(rates)}
                onChange={changed => setLines(current => current.map(item => item.key === changed.key ? changed : item))}
                onRemove={() => setLines(current => current.filter(item => item.key !== line.key))}
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 pt-4">
            <div className="text-lg font-bold">Celkem {formatCurrency(total)}</div>
            <div className="flex flex-wrap items-center gap-3">
              {ratesError ? (
                <LoadErrorNotice>Sazby se nepodařilo načíst.</LoadErrorNotice>
              ) : blocker && !isLineError && (
                <span className="text-sm text-gray-600">{blocker}</span>
              )}
              <Button type="button" onClick={handleSave} disabled={blocker !== null || isSaving}>
                {isSaving ? 'Ukládám...' : saveLabel(lines.length)}
              </Button>
            </div>
          </div>
        </>
      )}
    </fieldset>
  )
}
