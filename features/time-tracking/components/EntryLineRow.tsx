'use client'

import { useId } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { formatCurrency } from '@/lib/utils/currency'
import { formatEntryDuration } from '@/lib/utils/time'
import {
  getLineAmount,
  getLineMinutes,
  resolveHourlyRate,
  validateLine,
  withQuantity,
  type AgreedRates,
  type EntryLine,
  type RateSource,
} from '../lib/activityPricing'

const QUICK_MINUTES = [15, 30, 45, 60]

const RATE_LABELS: Record<RateSource, string> = {
  manual: 'Ruční sazba',
  project: 'Sazba projektu',
  phase: 'Sazba fáze',
  client: 'Sazba klienta',
  activity: 'Sazba činnosti',
  default: 'Výchozí sazba',
}

const parseNumber = (value: string) => value === '' ? null : Number(value)
const roundPrice = (value: number) => Math.round(value * 100) / 100
const parsePrice = (value: string) => value === '' ? null : roundPrice(Number(value))

interface EntryLineRowProps {
  line: EntryLine
  rates: AgreedRates
  showAgreedRateNotice: boolean
  onChange: (line: EntryLine) => void
  onRemove?: () => void
}

export function EntryLineRow({ line, rates, showAgreedRateNotice, onChange, onRemove }: EntryLineRowProps) {
  const id = useId()
  const isFixed = line.pricingType === 'fixed'
  const minutes = getLineMinutes(line)
  const { rate, source } = resolveHourlyRate(line, rates)
  const error = validateLine(line)

  const toggleTimeMode = () => onChange(line.timeMode === 'range'
    ? { ...line, timeMode: 'minutes', minutes: minutes > 0 ? minutes : line.minutes }
    : { ...line, timeMode: 'range' })

  return (
    <div className="space-y-3 rounded-lg border border-gray-200 p-4">
      <div className="flex items-start gap-2">
        <div className="flex-1">
          <Label htmlFor={`${id}-description`}>Popis *</Label>
          <Textarea
            id={`${id}-description`}
            value={line.description}
            onChange={event => onChange({ ...line, description: event.target.value })}
            rows={2}
            className="mt-1"
          />
        </div>
        {onRemove && (
          <Button type="button" variant="ghost" size="sm" onClick={onRemove} aria-label="Odebrat řádek">
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        {line.timeMode === 'minutes' ? (
          <>
            <div className="w-24">
              <Label htmlFor={`${id}-minutes`}>Čas (min)</Label>
              <Input
                id={`${id}-minutes`}
                type="number"
                min="1"
                max="1440"
                step="1"
                value={line.minutes ?? ''}
                onChange={event => onChange({ ...line, minutes: parseNumber(event.target.value) })}
                className="mt-1"
              />
            </div>
            <div className="flex gap-1" role="group" aria-label="Rychlá volba času">
              {QUICK_MINUTES.map(value => (
                <Button
                  key={value}
                  type="button"
                  variant={line.minutes === value ? 'default' : 'outline'}
                  size="sm"
                  aria-label={`${value} minut`}
                  aria-pressed={line.minutes === value}
                  onClick={() => onChange({ ...line, minutes: value })}
                >
                  {value}
                </Button>
              ))}
            </div>
          </>
        ) : (
          <>
            <div>
              <Label htmlFor={`${id}-start`}>Od</Label>
              <Input
                id={`${id}-start`}
                type="time"
                value={line.startTime}
                onChange={event => onChange({ ...line, startTime: event.target.value })}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor={`${id}-end`}>Do</Label>
              <Input
                id={`${id}-end`}
                type="time"
                value={line.endTime}
                onChange={event => onChange({ ...line, endTime: event.target.value })}
                className="mt-1"
              />
            </div>
          </>
        )}
        <Button type="button" variant="ghost" size="sm" onClick={toggleTimeMode}>
          {line.timeMode === 'range' ? 'Zadat minuty' : 'Zadat od–do'}
        </Button>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        {isFixed ? (
          <div className="flex gap-3">
            <div className="w-32">
              <Label htmlFor={`${id}-price`}>Cena za kus (Kč)</Label>
              <Input
                id={`${id}-price`}
                type="number"
                min="0"
                step="0.01"
                value={line.unitPrice === null ? '' : roundPrice(line.unitPrice)}
                onChange={event => onChange({ ...line, unitPrice: parsePrice(event.target.value) })}
                className="mt-1"
              />
            </div>
            <div className="w-20">
              <Label htmlFor={`${id}-quantity`}>Počet</Label>
              <Input
                id={`${id}-quantity`}
                type="number"
                min="1"
                step="1"
                value={line.quantity || ''}
                onChange={event => onChange(withQuantity(line, Number(event.target.value)))}
                className="mt-1"
              />
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-32">
              <Label htmlFor={`${id}-rate`}>Sazba (Kč/h)</Label>
              <Input
                id={`${id}-rate`}
                type="number"
                min="0"
                step="0.01"
                value={line.manualRate ?? ''}
                placeholder={String(rate)}
                onChange={event => onChange({ ...line, manualRate: parsePrice(event.target.value) })}
                className="mt-1"
              />
            </div>
            <span className="pb-2 text-sm text-gray-600">{RATE_LABELS[source]}</span>
          </div>
        )}
        <div className="ml-auto text-right">
          <div className="text-lg font-bold text-gray-900">{formatCurrency(getLineAmount(line, rates))}</div>
          <div className="text-sm text-gray-600">
            {minutes > 0 ? formatEntryDuration(minutes) : isFixed && 'čas nezapsán'}
          </div>
        </div>
      </div>

      {isFixed && showAgreedRateNotice && (
        <p className="text-sm text-amber-700">Klient má sjednanou sazbu. Zkontrolujte cenu.</p>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  )
}
