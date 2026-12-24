import { SupabaseClient } from '@supabase/supabase-js'
import { Database } from '@/types/database'
import { BaseService } from '@/lib/supabase/services/baseService'
import type { ActivityEntry } from '../types/activity.types'

export class ActivityService extends BaseService<'activities'> {
  protected readonly tableName = 'activities' as const

  constructor(supabase: SupabaseClient<Database>) {
    super(supabase)
  }

  /**
   * Get every entry that uses an activity, page by page past the Supabase row limit
   */
  async getActivityEntries(): Promise<ActivityEntry[]> {
    const entries: ActivityEntry[] = []
    const pageSize = 1000
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await this.supabase
        .from('entries')
        .select('activity_id, client_id, date, duration_minutes, hourly_rate, fixed_price, quantity')
        .not('activity_id', 'is', null)
        .order('id', { ascending: true })
        .range(offset, offset + pageSize - 1)

      if (error) throw error
      entries.push(...(data || []))
      if (!data || data.length < pageSize) return entries
    }
  }
}
