'use client'

import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import * as z from 'zod'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { Activity } from '../types/activity.types'

// Hourly length is copied into an entry, which covers one day at most. For a fixed price it is
// only a plan, and a yearly service can plan more.
const MAX_MINUTES = { hourly: 1440, fixed: 10000 }

export const activitySchema = z.object({
  name: z.string().trim().min(1, 'Název je povinný'),
  invoice_description: z.string().trim(),
  category: z.string().trim(),
  pricing_type: z.enum(['hourly', 'fixed']),
  price: z.string().refine(
    value => value !== '' && Number(value) >= 0 && Number(value) <= 99999999.99,
    'Zadejte cenu 0 Kč nebo vyšší'
  ),
  default_minutes: z.string(),
}).superRefine(({ pricing_type, default_minutes }, context) => {
  const minutes = Number(default_minutes)
  const max = MAX_MINUTES[pricing_type]
  if (default_minutes !== '' && (!Number.isInteger(minutes) || minutes < 1 || minutes > max)) {
    context.addIssue({
      code: 'custom',
      path: ['default_minutes'],
      message: `Zadejte celé minuty od 1 do ${max}`,
    })
  }
})

type ActivityFormValues = z.infer<typeof activitySchema>

export type ActivityFormData = Pick<
  Activity,
  'name' | 'invoice_description' | 'category' | 'pricing_type' | 'price' | 'default_minutes'
>

interface ActivityFormProps {
  activity?: Activity
  categories: string[]
  onSubmit: (data: ActivityFormData) => void | Promise<void>
  onCancel: () => void
  isLoading?: boolean
}

export function ActivityForm({ activity, categories, onSubmit, onCancel, isLoading }: ActivityFormProps) {
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<ActivityFormValues>({
    resolver: zodResolver(activitySchema),
    defaultValues: {
      name: activity?.name || '',
      invoice_description: activity?.invoice_description || '',
      category: activity?.category || '',
      pricing_type: activity?.pricing_type || 'hourly',
      price: activity?.price.toString() || '',
      default_minutes: activity?.default_minutes?.toString() || '',
    },
  })

  const pricingType = watch('pricing_type')

  const handleFormSubmit = async (values: ActivityFormValues) => {
    await onSubmit({
      name: values.name,
      invoice_description: values.invoice_description || null,
      category: values.category || null,
      pricing_type: values.pricing_type,
      price: Number(values.price),
      default_minutes: values.default_minutes ? Number(values.default_minutes) : null,
    })
  }

  return (
    <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-4">
      <div>
        <Label htmlFor="activity-name">Název *</Label>
        <Input id="activity-name" {...register('name')} className="mt-1" />
        {errors.name && <p className="text-sm text-red-600 mt-1">{errors.name.message}</p>}
      </div>

      <div>
        <Label htmlFor="activity-invoice-description">Popis na fakturu</Label>
        <Input id="activity-invoice-description" {...register('invoice_description')} className="mt-1" />
        <p className="text-sm text-gray-500 mt-1">Když zůstane prázdný, použije se název.</p>
      </div>

      <div>
        <Label htmlFor="activity-category">Skupina</Label>
        <Input id="activity-category" list="activity-categories" {...register('category')} className="mt-1" />
        <datalist id="activity-categories">
          {categories.map(category => <option key={category} value={category} />)}
        </datalist>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <Label htmlFor="activity-pricing-type">Způsob ceny</Label>
          <Select
            value={pricingType}
            onValueChange={value => setValue('pricing_type', value as Activity['pricing_type'])}
          >
            <SelectTrigger id="activity-pricing-type" className="mt-1">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="hourly">Podle času</SelectItem>
              <SelectItem value="fixed">Pevná cena</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div>
          <Label htmlFor="activity-price">Cena ({pricingType === 'fixed' ? 'Kč' : 'Kč/h'}) *</Label>
          <Input id="activity-price" type="number" step="0.01" min="0" {...register('price')} className="mt-1" />
          {errors.price && <p className="text-sm text-red-600 mt-1">{errors.price.message}</p>}
        </div>
      </div>

      <div>
        <Label htmlFor="activity-default-minutes">Obvyklá délka (min)</Label>
        <Input
          id="activity-default-minutes"
          type="number"
          step="1"
          min="1"
          max={MAX_MINUTES[pricingType]}
          {...register('default_minutes')}
          className="mt-1"
        />
        <p className="text-sm text-gray-500 mt-1">
          {pricingType === 'fixed'
            ? 'Slouží jen k porovnání se skutečným časem.'
            : 'Předvyplní se do nového záznamu.'}
        </p>
        {errors.default_minutes && (
          <p className="text-sm text-red-600 mt-1">{errors.default_minutes.message}</p>
        )}
      </div>

      {activity && <p className="text-sm text-gray-600">Změna platí jen pro nové záznamy.</p>}

      <div className="flex gap-3 sm:justify-end pt-4">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isLoading}>
          Zrušit
        </Button>
        <Button type="submit" disabled={isLoading}>
          {isLoading ? 'Ukládám...' : activity ? 'Uložit změny' : 'Přidat činnost'}
        </Button>
      </div>
    </form>
  )
}
