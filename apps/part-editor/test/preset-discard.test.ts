/**
 * Switching or reloading a preset replaces the form. When the form holds edits that are not saved
 * (a typed name, typed block text, or an applied block only previewed), the page asks first; only a
 * confirmed load drops them.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { loadPresets } from '../metadata/effects/load-presets.ts'
import { initial as presetsInitial, type IPresetsState } from '../metadata/stores/presets.ts'

/** In-memory store with the `get`/`update` surface effects use. */
class FakeStore<T> {
  /** Current value. */
  #value: T
  /** Creates the store with `value`. */
  constructor(value: T) {
    this.#value = value
  }
  /** Current value. */
  get(): T {
    return this.#value
  }
  /** Replaces the value with `fn(value)`. */
  update(fn: (value: T) => T): void {
    this.#value = fn(this.#value)
  }
}

/** One rendered file. */
const FILES = [{ path: 'a.json', content: '{}' }]

/** Server list with two presets. */
const LIST = {
  presets: [
    { id: 'ecommerce-admin', name: 'Shop', spec: { id: 'ecommerce-admin' }, files: FILES },
    { id: 'minimal-app', name: 'Minimal', spec: { id: 'minimal-app' }, files: FILES }
  ]
}

/** Loads with `detail` from presets state `start`; returns the state and how often it listed. */
async function load(detail: unknown, start: Partial<IPresetsState>) {
  /** Times the list was asked for. */
  let listed = 0
  const presets = new FakeStore<IPresetsState>({ ...presetsInitial, ...start })
  await loadPresets({
    detail,
    stores: { presets },
    resources: {
      'dev-server': {
        listPresets: async () => {
          listed += 1
          return LIST
        }
      }
    }
  } as never)
  return { state: presets.get(), listed }
}

describe('preset switch with unsaved edits', () => {
  it('asks before switching away from a typed name', async () => {
    const { state, listed } = await load('minimal-app', {
      nameDraft: { edited: true, text: 'Mine' }
    })
    expect(listed).toBe(0)
    expect([state.discardOpen, state.pendingLoad, state.nameDraft.text]).toEqual([
      true,
      'minimal-app',
      'Mine'
    ])
  })

  it('asks before reloading over a previewed block', async () => {
    const { state } = await load(undefined, {
      status: { kind: 'previewed', id: 'ecommerce-admin', count: 2, error: '' }
    })
    expect([state.discardOpen, state.pendingLoad]).toEqual([true, 'ecommerce-admin'])
  })

  it('loads at once when nothing is unsaved', async () => {
    const { state, listed } = await load('minimal-app', {})
    expect([listed, state.activeId, state.discardOpen]).toEqual([1, 'minimal-app', false])
  })

  it('drops the edits and loads once the user confirms', async () => {
    const { state } = await load(
      { id: 'minimal-app', force: true },
      { blockDrafts: { theme: '{' }, discardOpen: true, pendingLoad: 'minimal-app' }
    )
    expect([state.activeId, state.blockDrafts, state.discardOpen]).toEqual([
      'minimal-app',
      {},
      false
    ])
  })

  it('offers discard and keep-editing buttons on the page', () => {
    /** Presets page text. */
    const page = readFileSync(new URL('../metadata/pages/presets.json', import.meta.url), 'utf8')
    expect(page).toContain('"id": "preset-discard-confirm"')
    expect(page).toContain('"id": "preset-discard-cancel"')
  })
})

describe('presets page title', () => {
  it('follows the UI language', () => {
    /** Presets page metadata. */
    const page = JSON.parse(
      readFileSync(new URL('../metadata/pages/presets.json', import.meta.url), 'utf8')
    ) as { readonly title: unknown }
    expect(page.title).toEqual({ $t: 'studio:presetsTitle' })
  })
})
