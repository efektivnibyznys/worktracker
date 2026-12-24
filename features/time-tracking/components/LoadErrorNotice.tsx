'use client'

import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'

export function retryFailedQueries(client: QueryClient): Promise<void> {
  return client.refetchQueries({ type: 'active', predicate: query => query.state.status === 'error' })
}

/** Offers another attempt instead of a page reload, which would interrupt unsaved work. */
export function LoadErrorNotice({ children }: { children: string }) {
  const queryClient = useQueryClient()
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-red-600" role="alert">
      <span>{children}</span>
      <Button type="button" variant="outline" size="sm" onClick={() => retryFailedQueries(queryClient)}>
        Zkusit znovu
      </Button>
    </div>
  )
}
