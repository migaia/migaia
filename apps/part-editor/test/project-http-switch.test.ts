/**
 * The top bar's request controller switch: a human sees the project's `http` controller (fetch when
 * the config names none) among the controllers it can switch to, and picking another writes `http`
 * through `set-project-config` and reloads the scanned state.
 */
import { describe, expect, it } from 'vitest'
import { computeProjectHttpView } from '../metadata/derives/project-http-view.ts'
import { switchHttp } from '../metadata/effects/switch-http.ts'
import type { IState } from '../metadata/types.ts'

/** Derive input for an editable project whose state is `state`. */
function stores(state: Partial<IState>, locale: 'en' | 'zh' = 'en') {
  return {
    project: {
      projectId: 'shop',
      projects: [{ id: 'shop', name: 'shop' }],
      state: state as IState
    },
    ui: { locale }
  } as never
}

describe('request controller switch view', () => {
  it('shows the named controller and labels every option', () => {
    expect(computeProjectHttpView(stores({ http: 'xhr', httpFeatures: ['fetch', 'xhr'] }))).toEqual(
      {
        http: 'xhr',
        httpOptions: [
          { value: 'fetch', label: 'Fetch' },
          { value: 'xhr', label: 'XMLHttpRequest' }
        ],
        showHttpSelect: true
      }
    )
  })

  it('shows fetch when the config names no controller', () => {
    expect(computeProjectHttpView(stores({ httpFeatures: ['fetch', 'xhr'] })).http).toBe('fetch')
  })

  it('hides the switch when there is nothing to choose', () => {
    expect(computeProjectHttpView(stores({ httpFeatures: ['fetch'] })).showHttpSelect).toBe(false)
  })
})

/** Minimal store holding `value`. */
class Box<T> {
  /** Current value. */
  value: T
  /** Creates a store holding `value`. */
  constructor(value: T) {
    this.value = value
  }
  /** Current value. */
  get(): T {
    return this.value
  }
  /** Replaces the value with `fn(value)`. */
  update(fn: (value: T) => T): void {
    this.value = fn(this.value)
  }
}

describe('request controller switch effect', () => {
  it('writes the picked controller and reloads the state', async () => {
    /** Edit commands sent. */
    const sent: unknown[] = []
    /** Project store. */
    const project = new Box({ projectId: 'shop', state: { httpFeatures: ['fetch', 'xhr'] } })
    /** UI store. */
    const ui = new Box({ locale: 'en' })
    await switchHttp({
      detail: { http: 'xhr' },
      stores: { project, ui },
      resources: {
        'dev-server': {
          runEditCommand: async (input: unknown) => (sent.push(input), { ok: true }),
          getState: async () => ({ http: 'xhr', httpFeatures: ['fetch', 'xhr'] })
        }
      }
    } as never)
    expect(sent).toEqual([
      { project: 'shop', command: 'set-project-config', payload: { config: { http: 'xhr' } } }
    ])
    expect(project.value.state).toEqual({ http: 'xhr', httpFeatures: ['fetch', 'xhr'] })
  })

  it('sends nothing when the picked controller is already in use', async () => {
    /** Edit commands sent. */
    const sent: unknown[] = []
    /** Project store: no `http` named, so fetch is in use. */
    const project = new Box({ projectId: 'shop', state: { httpFeatures: ['fetch', 'xhr'] } })
    await switchHttp({
      detail: { http: 'fetch' },
      stores: { project, ui: new Box({ locale: 'en' }) },
      resources: { 'dev-server': { runEditCommand: async (i: unknown) => (sent.push(i), {}) } }
    } as never)
    expect(sent).toEqual([])
  })
})
