import test from 'node:test'
import assert from 'node:assert/strict'
import { clearDraft, loadDraft, storeDraft } from './entryDraft.ts'

const useStorage = value => Object.defineProperty(globalThis, 'sessionStorage', { value, configurable: true, writable: true })
const createStorage = (items = new Map()) => ({
  getItem: key => items.get(key) ?? null,
  setItem: (key, value) => items.set(key, value),
  removeItem: key => items.delete(key),
})
const draft = {
  clientId: 'client-1', projectChoice: undefined, phaseChoice: null, date: '2026-12-24',
  lines: [{ key: 'a', description: 'X' }],
}

test('unsaved lines come back for the same account only', () => {
  useStorage(createStorage())
  storeDraft('user-1', draft)
  assert.deepEqual({ projectChoice: undefined, ...loadDraft('user-1') }, draft)
  assert.equal(loadDraft('user-2'), null)
  assert.equal(loadDraft(undefined), null)
})

test('a draft disappears when it has no lines or is cleared', () => {
  useStorage(createStorage())
  storeDraft('user-1', draft)
  storeDraft('user-1', { ...draft, lines: [] })
  assert.equal(loadDraft('user-1'), null)
  storeDraft('user-1', draft)
  clearDraft('user-1')
  assert.equal(loadDraft('user-1'), null)
})

test('the form keeps working when the browser storage is damaged or blocked', () => {
  useStorage({ ...createStorage(), getItem: () => '{broken' })
  assert.equal(loadDraft('user-1'), null)
  const blocked = () => { throw new Error('blocked') }
  useStorage({ getItem: blocked, setItem: blocked, removeItem: blocked })
  assert.equal(loadDraft('user-1'), null)
  storeDraft('user-1', draft)
  clearDraft('user-1')
})
