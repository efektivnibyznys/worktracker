import type { EntryLine } from './activityPricing'

/** Everything typed into the quick-entry form that has not been saved yet. */
export interface EntryDraft {
  clientId: string
  projectChoice?: string | null
  phaseChoice?: string | null
  date: string
  lines: EntryLine[]
}

// Kept for the browser tab only. The number changes when the stored shape does.
const draftKey = (userId: string) => `entry-draft:1:${userId}`

/** An expired session removes the whole form, so the draft has to live outside of it. */
export function loadDraft(userId: string | undefined): EntryDraft | null {
  if (!userId) return null
  try {
    return JSON.parse(sessionStorage.getItem(draftKey(userId)) ?? 'null')
  } catch {
    return null
  }
}

export function storeDraft(userId: string, draft: EntryDraft): void {
  if (draft.lines.length === 0) return clearDraft(userId)
  try {
    sessionStorage.setItem(draftKey(userId), JSON.stringify(draft))
  } catch {
    // Without browser storage the form still works, it only cannot restore the lines.
  }
}

export function clearDraft(userId: string): void {
  try {
    sessionStorage.removeItem(draftKey(userId))
  } catch {
    // Nothing was stored.
  }
}
