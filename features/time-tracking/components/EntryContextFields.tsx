'use client'

import { useId } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

const NONE = 'none'

interface Option {
  id: string
  name: string
}

interface OptionalSelectProps {
  id: string
  label: string
  noneLabel: string
  value: string | null
  options: Option[]
  disabled: boolean
  onChange: (value: string | null) => void
}

function OptionalSelect({ id, label, noneLabel, value, options, disabled, onChange }: OptionalSelectProps) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={value ?? NONE}
        onValueChange={next => onChange(next === NONE ? null : next)}
        disabled={disabled}
      >
        <SelectTrigger id={id} className="mt-1">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{noneLabel}</SelectItem>
          {options.map(option => (
            <SelectItem key={option.id} value={option.id}>{option.name}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

interface EntryContextFieldsProps {
  clients: Option[]
  projects: Option[]
  phases: Option[]
  clientId: string
  projectId: string | null
  phaseId: string | null
  date: string
  onClientChange: (clientId: string) => void
  onProjectChange: (projectId: string | null) => void
  onPhaseChange: (phaseId: string | null) => void
  onDateChange: (date: string) => void
}

export function EntryContextFields({
  clients,
  projects,
  phases,
  clientId,
  projectId,
  phaseId,
  date,
  onClientChange,
  onProjectChange,
  onPhaseChange,
  onDateChange,
}: EntryContextFieldsProps) {
  const id = useId()

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div>
        <Label htmlFor={`${id}-client`}>Klient *</Label>
        <Select value={clientId} onValueChange={onClientChange}>
          <SelectTrigger id={`${id}-client`} className="mt-1">
            <SelectValue placeholder="Vyberte klienta" />
          </SelectTrigger>
          <SelectContent>
            {clients.map(client => (
              <SelectItem key={client.id} value={client.id}>{client.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div>
        <Label htmlFor={`${id}-date`}>Datum *</Label>
        <Input
          id={`${id}-date`}
          type="date"
          value={date}
          onChange={event => onDateChange(event.target.value)}
          className="mt-1"
        />
        {!date && <p className="mt-1 text-sm text-red-600">Datum je povinné</p>}
      </div>
      <OptionalSelect
        id={`${id}-project`}
        label="Projekt"
        noneLabel="Bez projektu"
        value={projectId}
        options={projects}
        disabled={projects.length === 0}
        onChange={onProjectChange}
      />
      <OptionalSelect
        id={`${id}-phase`}
        label="Fáze"
        noneLabel="Bez fáze"
        value={phaseId}
        options={phases}
        disabled={phases.length === 0}
        onChange={onPhaseChange}
      />
    </div>
  )
}
