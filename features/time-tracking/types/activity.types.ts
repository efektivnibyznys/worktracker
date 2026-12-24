import { Database } from '@/types/database'
import type { Entry } from './entry.types'

export type Activity = Database['public']['Tables']['activities']['Row']
export type ActivityInsert = Database['public']['Tables']['activities']['Insert']
export type ActivityUpdate = Database['public']['Tables']['activities']['Update']

/** Entry fields needed to rank activities, search past work and compare planned with real time. */
export type ActivityEntry = Pick<
  Entry,
  'activity_id' | 'client_id' | 'date' | 'description' | 'duration_minutes' | 'hourly_rate' | 'fixed_price' | 'quantity'
>
