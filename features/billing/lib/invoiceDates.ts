import { addDays, format } from 'date-fns'

/** Default dates in local time. The invoice number follows the year of the issue date. */
export function getDefaultInvoiceDates(dueDays: number, now = new Date()): { issueDate: string; dueDate: string } {
  return { issueDate: format(now, 'yyyy-MM-dd'), dueDate: format(addDays(now, dueDays), 'yyyy-MM-dd') }
}
