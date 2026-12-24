'use client'

import { useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createClient as createSupabaseClient } from '@/lib/supabase/client'
import { ActivityService } from '../services/activityService'
import { ActivityInsert, ActivityUpdate } from '../types/activity.types'

const ACTIVITIES_KEY = 'activities'

export function useActivities() {
  // Memoize supabase client and service to avoid recreation on every render
  const supabase = useMemo(() => createSupabaseClient(), [])
  const activityService = useMemo(() => new ActivityService(supabase), [supabase])
  const queryClient = useQueryClient()

  const activitiesQuery = useQuery({
    queryKey: [ACTIVITIES_KEY],
    queryFn: () => activityService.getAll(),
  })

  // Stored under the entries key, so saving an entry refreshes the statistics.
  const entriesQuery = useQuery({
    queryKey: ['entries', ACTIVITIES_KEY],
    queryFn: () => activityService.getActivityEntries(),
  })

  const onSuccess = () => queryClient.invalidateQueries({ queryKey: [ACTIVITIES_KEY] })

  const createActivity = useMutation({
    mutationFn: (data: ActivityInsert) => activityService.create(data),
    onSuccess,
  })

  const updateActivity = useMutation({
    mutationFn: ({ id, data }: { id: string; data: ActivityUpdate }) => activityService.update(id, data),
    onSuccess,
  })

  const deleteActivity = useMutation({
    mutationFn: (id: string) => activityService.delete(id),
    onSuccess,
  })

  return {
    activities: activitiesQuery.data || [],
    activityEntries: entriesQuery.data || [],
    isLoading: activitiesQuery.isLoading || entriesQuery.isLoading,
    error: activitiesQuery.error || entriesQuery.error,
    createActivity,
    updateActivity,
    deleteActivity,
  }
}
