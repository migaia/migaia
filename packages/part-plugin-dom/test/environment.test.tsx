import { act, useEffect, useSyncExternalStore } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { FormRuntime } from '@migaia/part-runtime'
import { envRuntime, setPageTitle, useEnv, useLeavePrompt } from '../src/index.ts'
import { mountReact, type IMountedTestRoot } from './helpers/react-mount.ts'

/** Active mounted React roots cleaned up after each test. */
const mountedRoots: IMountedTestRoot[] = []

/** Saved initial `document.title` restored after each test. */
const initialTitle = document.title

/** Original property descriptor for `navigator.onLine`, if overridden on the instance. */
const originalOnLineDesc = Object.getOwnPropertyDescriptor(navigator, 'onLine')

/** Restores `navigator.onLine` to its native browser descriptor. */
function restoreNavigatorOnLine(): void {
  if (originalOnLineDesc !== undefined) {
    Object.defineProperty(navigator, 'onLine', originalOnLineDesc)
  } else {
    delete (navigator as unknown as { onLine?: boolean }).onLine
  }
  envRuntime.refresh()
}

afterEach(async () => {
  while (mountedRoots.length > 0) {
    /** Most recently mounted React root handle. */
    const root = mountedRoots.pop()
    if (root !== undefined) await root.unmount()
  }
  restoreNavigatorOnLine()
  setPageTitle(initialTitle)
})

/** Props accepted by `EnvironmentHost`. */
type IEnvironmentHostProps = {
  readonly title: string
  readonly form: FormRuntime
}

/** Component binding `env.online`, dynamic document title, and form-dirty leave prompt. */
function EnvironmentHost(props: IEnvironmentHostProps) {
  /** Reactive browser online state subscribed through `useEnv`. */
  const online = useEnv<boolean>('online')
  /** Reactive document title subscribed through `useEnv`. */
  const envTitle = useEnv<string>('title')
  /** Reactive form snapshot supplying `dirty` state for leave prompt. */
  const formSnap = useSyncExternalStore(props.form.subscribe, props.form.getSnapshot)

  useEffect(() => {
    setPageTitle(props.title)
  }, [props.title])

  useLeavePrompt(formSnap.dirty, 'Unsaved changes will be lost.')

  return (
    <div>
      <span data-testid="env-online">{online ? 'online' : 'offline'}</span>
      <span data-testid="env-title">{envTitle}</span>
      <span data-testid="form-dirty">{formSnap.dirty ? 'dirty' : 'clean'}</span>
    </div>
  )
}

/** Sets a configurable `navigator.onLine` getter and dispatches the matching window event. */
function simulateNetworkState(online: boolean): void {
  Object.defineProperty(navigator, 'onLine', {
    configurable: true,
    get: () => online
  })
  window.dispatchEvent(new Event(online ? 'online' : 'offline'))
}

describe('browser environment bindings, dynamic title, and dirty form leave prompt', () => {
  it('updates env.online on offline/online events, syncs bound page title, and guards dirty forms on beforeunload', async () => {
    /** Built-in runtime form tracking dirty state for a single text field. */
    const form = new FormRuntime('order-form', {
      kind: 'model',
      fields: {
        name: { type: 'string', default: 'Initial' }
      }
    })

    /** Mounted environment host with initial title and clean form. */
    const mounted = await mountReact(<EnvironmentHost title="Orders — Overview" form={form} />)
    mountedRoots.push(mounted)

    expect(document.title).toBe('Orders — Overview')
    expect(mounted.container.querySelector('[data-testid="env-title"]')?.textContent).toBe(
      'Orders — Overview'
    )
    expect(mounted.container.querySelector('[data-testid="env-online"]')?.textContent).toBe(
      'online'
    )
    expect(typeof envRuntime.get('visible')).toBe('boolean')
    expect(typeof envRuntime.get('focused')).toBe('boolean')

    /** Offline transition updates `useEnv('online')` reactively. */
    await act(async () => {
      simulateNetworkState(false)
    })
    expect(mounted.container.querySelector('[data-testid="env-online"]')?.textContent).toBe(
      'offline'
    )

    /** Online recovery updates `useEnv('online')` back to true. */
    await act(async () => {
      simulateNetworkState(true)
    })
    expect(mounted.container.querySelector('[data-testid="env-online"]')?.textContent).toBe(
      'online'
    )

    /** Changing the bound title prop updates both `document.title` and `useEnv('title')`. */
    await mounted.rerender(<EnvironmentHost title="Orders — Detail #42" form={form} />)
    expect(document.title).toBe('Orders — Detail #42')
    expect(mounted.container.querySelector('[data-testid="env-title"]')?.textContent).toBe(
      'Orders — Detail #42'
    )

    /** Clean form does NOT prevent `beforeunload`. */
    const cleanUnload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(cleanUnload)
    expect(cleanUnload.defaultPrevented).toBe(false)

    /** Modifying a form field arms the leave prompt on `beforeunload`. */
    await act(async () => {
      form.setValue('name', 'Edited')
    })
    expect(mounted.container.querySelector('[data-testid="form-dirty"]')?.textContent).toBe('dirty')
    const dirtyUnload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(dirtyUnload)
    expect(dirtyUnload.defaultPrevented).toBe(true)

    /** Resetting the form disarms the leave prompt. */
    await act(async () => {
      form.reset()
    })
    expect(mounted.container.querySelector('[data-testid="form-dirty"]')?.textContent).toBe('clean')
    const resetUnload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(resetUnload)
    expect(resetUnload.defaultPrevented).toBe(false)
  })
})
