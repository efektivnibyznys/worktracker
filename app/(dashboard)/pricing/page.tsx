'use client'

import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { ActivityForm, ActivityFormData } from '@/features/time-tracking/components/ActivityForm'
import { useActivities } from '@/features/time-tracking/hooks/useActivities'
import { ActivitySummary, compareActivities, summarizeActivities } from '@/features/time-tracking/lib/activityStats'
import type { Activity } from '@/features/time-tracking/types/activity.types'
import { usePageMetadata } from '@/lib/hooks/usePageMetadata'
import { useAuthStore } from '@/lib/stores/authStore'
import { formatCurrency } from '@/lib/utils/currency'
import { logger } from '@/lib/utils/logger'

function describeTime(activity: Activity, summary?: ActivitySummary): string {
  return [
    activity.default_minutes && `plán ${activity.default_minutes} min`,
    summary?.averageMinutes != null && `skutečnost ${summary.averageMinutes} min`,
    summary?.revenuePerHour != null && `${formatCurrency(summary.revenuePerHour)}/h`,
  ].filter(Boolean).join(' · ')
}

export default function PricingPage() {
  usePageMetadata({
    title: 'Ceník | Work Tracker',
    description: 'Ceník činností',
  })

  const { user } = useAuthStore()
  const {
    activities,
    activityEntries,
    isLoading,
    error,
    createActivity,
    updateActivity,
    deleteActivity,
  } = useActivities()
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [editingActivity, setEditingActivity] = useState<Activity | null>(null)
  const [showArchived, setShowArchived] = useState(false)

  const summaries = useMemo(() => summarizeActivities(activityEntries), [activityEntries])
  const categories = useMemo(
    () => [...new Set(activities.flatMap(activity => activity.category ?? []))].sort((a, b) => a.localeCompare(b, 'cs')),
    [activities]
  )
  const hasArchived = activities.some(activity => activity.archived_at)
  const groups = useMemo(() => {
    const byCategory = new Map<string, Activity[]>()
    activities
      .filter(activity => showArchived || !activity.archived_at)
      .sort(compareActivities)
      .forEach(activity => {
        const category = activity.category || 'Bez skupiny'
        byCategory.set(category, [...(byCategory.get(category) ?? []), activity])
      })
    return [...byCategory]
  }, [activities, showArchived])

  const openForm = (activity: Activity | null) => {
    setEditingActivity(activity)
    setIsDialogOpen(true)
  }

  const run = async (action: string, operation: () => Promise<unknown>, success: string, failure: string) => {
    try {
      await operation()
      toast.success(success)
      return true
    } catch (operationError) {
      toast.error(failure)
      logger.error(failure, operationError, { component: 'PricingPage', action })
      return false
    }
  }

  const handleSubmit = async (data: ActivityFormData) => {
    const saved = editingActivity
      ? await run('update', () => updateActivity.mutateAsync({ id: editingActivity.id, data }),
        'Činnost byla upravena', 'Nepodařilo se upravit činnost')
      : await run('create', () => createActivity.mutateAsync({ ...data, user_id: user!.id }),
        'Činnost byla přidána', 'Nepodařilo se přidat činnost')
    if (saved) setIsDialogOpen(false)
  }

  const handleArchive = (activity: Activity) => run(
    'archive',
    () => updateActivity.mutateAsync({
      id: activity.id,
      data: { archived_at: activity.archived_at ? null : new Date().toISOString() },
    }),
    activity.archived_at ? 'Činnost byla obnovena' : 'Činnost byla archivována',
    activity.archived_at ? 'Nepodařilo se obnovit činnost' : 'Nepodařilo se archivovat činnost'
  )

  const handleDelete = async (activity: Activity) => {
    if (!confirm(`Opravdu chcete smazat činnost „${activity.name}“?`)) return
    await run('delete', () => deleteActivity.mutateAsync(activity.id),
      'Činnost byla smazána', 'Nepodařilo se smazat činnost')
  }

  if (isLoading) {
    return <div className="py-12 text-center text-gray-600">Načítání...</div>
  }

  if (error) {
    return <div className="py-12 text-center text-red-600">Ceník se nepodařilo načíst. Obnovte stránku.</div>
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold text-gray-900">Ceník</h1>
        <div className="flex flex-wrap gap-2">
          {hasArchived && (
            <Button variant="outline" onClick={() => setShowArchived(!showArchived)}>
              {showArchived ? 'Skrýt archivované' : 'Zobrazit archivované'}
            </Button>
          )}
          {activities.length > 0 && <Button onClick={() => openForm(null)}>Přidat činnost</Button>}
        </div>
      </div>

      {activities.length === 0 && (
        <Card>
          <CardContent className="py-12 text-center">
            <p className="mb-4 text-gray-600">Zatím tu není žádná činnost.</p>
            <Button onClick={() => openForm(null)}>Přidat činnost</Button>
          </CardContent>
        </Card>
      )}

      {groups.map(([category, items]) => (
        <Card key={category}>
          <CardHeader>
            <CardTitle className="text-lg">{category}</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-gray-200">
            {items.map(activity => {
              const summary = summaries.get(activity.id)
              const time = describeTime(activity, summary)
              return (
                <div key={activity.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1 basis-60">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-gray-900">{activity.name}</span>
                      {activity.archived_at && <Badge variant="secondary">Archivováno</Badge>}
                    </div>
                    {time && <div className="text-sm text-gray-600">{time}</div>}
                  </div>
                  <div className="font-semibold text-gray-900">
                    {formatCurrency(activity.price)}{activity.pricing_type === 'hourly' && '/h'}
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => openForm(activity)}>Upravit</Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleArchive(activity)}
                      disabled={updateActivity.isPending}
                    >
                      {activity.archived_at ? 'Obnovit' : 'Archivovat'}
                    </Button>
                    {!summary && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-red-600 hover:text-red-700"
                        onClick={() => handleDelete(activity)}
                        disabled={deleteActivity.isPending}
                      >
                        Smazat
                      </Button>
                    )}
                  </div>
                </div>
              )
            })}
          </CardContent>
        </Card>
      ))}

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingActivity ? 'Upravit činnost' : 'Přidat činnost'}</DialogTitle>
            <DialogDescription>Cena se doplní k záznamu, když činnost vyberete.</DialogDescription>
          </DialogHeader>
          <ActivityForm
            key={editingActivity?.id ?? 'new'}
            activity={editingActivity ?? undefined}
            categories={categories}
            onSubmit={handleSubmit}
            onCancel={() => setIsDialogOpen(false)}
            isLoading={createActivity.isPending || updateActivity.isPending}
          />
        </DialogContent>
      </Dialog>
    </div>
  )
}
