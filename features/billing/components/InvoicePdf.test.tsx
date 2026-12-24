import test from 'node:test'
import assert from 'node:assert/strict'
import { isValidElement, type ReactNode } from 'react'
import { InvoicePdf } from './InvoicePdf'
import type { InvoiceWithRelations } from '../types/invoice.types'
import type { Settings } from '@/features/time-tracking/types/settings.types'

const invoice = {
  invoice_number: '2026-0001', issue_date: '2026-12-31', due_date: '2027-01-14', status: 'draft',
  invoice_type: 'standalone', subtotal: 450.5, tax_rate: 0, tax_amount: 0, total_amount: 450.5,
  client_name: 'Odběratel', client_address: 'Zkušební 1', client_ico: '12345678', bank_account: '123456789/0100',
  items: [{ description: 'Práce', quantity: 1, unit: 'ks', unit_price: 450.5, total_price: 450.5 }],
} as unknown as InvoiceWithRelations
const settings = {
  company_name: 'Dodavatel', company_address: 'Ukázková 2', company_ico: '87654321', bank_account: '123456789/0100',
} as unknown as Settings

// The document is a plain element tree, so its text can be read without drawing a PDF.
function getText(node: ReactNode): string {
  if (Array.isArray(node)) return node.map(getText).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) return `${getText(node.props.children)}\n`
  return typeof node === 'string' || typeof node === 'number' ? String(node) : ''
}

test('the invoice of a supplier outside VAT is not presented as a tax document', () => {
  const text = getText(InvoicePdf({ invoice, settings, qrCodeUrl: null }))
  assert.match(text, /^FAKTURA$/m)
  assert.doesNotMatch(text, /daňový doklad/i)
  assert.doesNotMatch(text, /zdan/i)
  assert.doesNotMatch(text, /DPH \d/)
})

test('the invoice states the trade register entry and that the supplier is not a VAT payer', () => {
  const text = getText(InvoicePdf({ invoice, settings, qrCodeUrl: null }))
  assert.match(text, /^Fyzická osoba zapsaná v živnostenském rejstříku$/m)
  assert.match(text, /^Nejsem plátce DPH$/m)
  for (const required of ['Dodavatel', 'Ukázková 2', 'IČO: 87654321', '31.12.2026', '14.01.2027', 'Číslo: 2026-0001']) {
    assert.ok(text.includes(required), required)
  }
})
