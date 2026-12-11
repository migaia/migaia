// @vitest-environment jsdom
/**
 * Shell dialog queue and host: dialogs open strictly one at a time in FIFO order and each `open`
 * settles with the user's choice; the host renders the active dialog with its preset, shows a count
 * only when more wait, cancels on Escape, and answers app dialog requests (`openAppDialog`).
 */
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { openAppDialog } from '@migaia/part-runtime/shell'
import { DialogQueue, dialogQueue, shellDialogQueue } from '../src/shell/dialog-queue.ts'
import { ShellDialogHostProvider } from '../src/shell/dialog-host-provider.tsx'
import { flush, mount, type IMounted } from './helpers/runtime-render.tsx'

/** Roots unmounted after each test. */
const mounted: IMounted[] = []

afterEach(async () => {
  for (const root of mounted.splice(0)) await root.unmount()
  while (shellDialogQueue.cancel()) {
    // Drain dialogs left on the shared queue.
  }
})

/** Mounts `element` and tracks the root for cleanup. */
async function render(element: ReactNode): Promise<IMounted> {
  /** Mounted root. */
  const root = await mount(element)
  mounted.push(root)
  return root
}

describe('DialogQueue', () => {
  it('opens immediately when idle with default labels and ids', () => {
    /** Queue under test. */
    const queue = new DialogQueue()
    void queue.open({ title: 'Delete?', body: 'Gone for good' })
    expect(queue.get()).toEqual({
      active: {
        id: 'dialog-1',
        title: 'Delete?',
        body: 'Gone for good',
        confirmLabel: 'Confirm',
        cancelLabel: 'Cancel'
      },
      pendingCount: 0,
      queueLength: 1
    })
  })

  it('settles in FIFO order and goes idle after the last dialog', async () => {
    /** Queue under test. */
    const queue = new DialogQueue()
    /** Notifications. */
    let notified = 0
    /** Unsubscribe. */
    const off = queue.subscribe(() => {
      notified += 1
    })
    /** First dialog result. */
    const first = queue.open({
      id: 'a',
      title: 'A',
      body: '',
      confirmLabel: 'Yes',
      cancelLabel: 'No'
    })
    /** Second dialog result. */
    const second = queue.open({ id: 'b', title: 'B', body: '' })
    expect(queue.get()).toMatchObject({ pendingCount: 1, queueLength: 2 })
    expect(queue.get().active?.confirmLabel).toBe('Yes')
    expect(queue.confirm()).toBe(true)
    expect(queue.get().active?.id).toBe('b')
    expect(queue.cancel()).toBe(true)
    await expect(first).resolves.toBe(true)
    await expect(second).resolves.toBe(false)
    expect(queue.get()).toEqual({ active: undefined, pendingCount: 0, queueLength: 0 })
    expect(queue.confirm()).toBe(false)
    expect(notified).toBe(4)
    off()
    void queue.open({ title: 'C', body: '' })
    expect(notified).toBe(4)
  })

  it('keeps FIFO order across the compaction of a long queue', async () => {
    /** Queue under test. */
    const queue = new DialogQueue()
    /** Results in open order. */
    const results: Promise<boolean>[] = []
    for (let i = 0; i < 40; i += 1) results.push(queue.open({ id: `d${i}`, title: '', body: '' }))
    for (let i = 0; i < 35; i += 1) queue.confirm()
    expect(queue.get()).toMatchObject({ pendingCount: 4, queueLength: 5 })
    expect(queue.get().active?.id).toBe('d35')
    for (let i = 0; i < 5; i += 1) queue.cancel()
    expect(await Promise.all(results)).toEqual([
      ...Array.from({ length: 35 }, () => true),
      ...Array.from({ length: 5 }, () => false)
    ])
  })

  it('exposes the shared queue under both names', () => {
    expect(shellDialogQueue).toBe(dialogQueue)
  })
})

/** Element of `testId` inside `root`. */
function byTestId(root: IMounted, testId: string): HTMLElement | null {
  return root.container.querySelector(`[data-testid="${testId}"]`)
}

describe('ShellDialogHostProvider', () => {
  it('renders children only while idle and the active dialog with its default preset', async () => {
    /** Queue of this host. */
    const queue = new DialogQueue()
    const root = await render(
      <ShellDialogHostProvider queue={queue}>
        <p>app</p>
      </ShellDialogHostProvider>
    )
    expect(root.container.textContent).toBe('app')
    /** Pending result. */
    let result: Promise<boolean> | undefined
    await flush(() => {
      result = queue.open({ id: 'x', title: 'Leave?', body: 'Unsaved', confirmLabel: 'Leave' })
    })
    /** Dialog panel. */
    const panel = byTestId(root, 'dialog-host')
    expect(panel?.getAttribute('role')).toBe('dialog')
    expect(panel?.dataset.dialogStyle).toBe('default')
    expect(panel?.getAttribute('aria-labelledby')).toBe('shell-dialog-title-x')
    expect(byTestId(root, 'dialog-title')?.textContent).toBe('Leave?')
    expect(byTestId(root, 'dialog-body')?.textContent).toBe('Unsaved')
    expect(byTestId(root, 'dialog-queue-badge')).toBeNull()
    await flush(() => byTestId(root, 'dialog-confirm')?.click())
    await expect(result).resolves.toBe(true)
    expect(byTestId(root, 'dialog-host')).toBeNull()
  })

  it('applies the configured preset, part, class and test id, counts waiting dialogs, and cancels', async () => {
    /** Queue of this host. */
    const queue = new DialogQueue()
    const root = await render(
      <ShellDialogHostProvider
        queue={queue}
        dialogStyle="card"
        dialogPart="confirm-card"
        dialogClassName="overlay"
        dialogTestId="my-dialog"
      />
    )
    /** First result. */
    let first: Promise<boolean> | undefined
    await flush(() => {
      first = queue.open({ title: 'One', body: '' })
      void queue.open({ title: 'Two', body: '' })
    })
    /** Dialog panel. */
    const panel = byTestId(root, 'my-dialog')
    expect(panel?.dataset.dialogStyle).toBe('card')
    expect(panel?.dataset.dialogPart).toBe('confirm-card')
    expect(panel?.dataset.pendingCount).toBe('1')
    expect(panel?.parentElement?.className).toBe('overlay')
    expect(byTestId(root, 'dialog-queue-badge')?.textContent).toBe('2')
    await flush(() => byTestId(root, 'dialog-cancel')?.click())
    await expect(first).resolves.toBe(false)
    expect(byTestId(root, 'dialog-title')?.textContent).toBe('Two')
  })

  it('cancels the active dialog on Escape only', async () => {
    /** Queue of this host. */
    const queue = new DialogQueue()
    await render(<ShellDialogHostProvider queue={queue} dialogStyle="compact" />)
    /** Pending result. */
    let result: Promise<boolean> | undefined
    await flush(() => {
      result = queue.open({ title: 'Esc', body: '' })
    })
    await flush(() => window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' })))
    expect(queue.get().active?.title).toBe('Esc')
    await flush(() => window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' })))
    await expect(result).resolves.toBe(false)
  })

  it('answers app dialog requests through the shared queue', async () => {
    const root = await render(<ShellDialogHostProvider />)
    /** Confirmed request with args. */
    let confirmed: Promise<unknown> | undefined
    await flush(() => {
      confirmed = openAppDialog({ dialog: 'pick', args: { id: 7 } })
    })
    expect(byTestId(root, 'dialog-title')?.textContent).toBe('pick')
    expect(byTestId(root, 'dialog-body')?.textContent).toBe('{"id":7}')
    await flush(() => byTestId(root, 'dialog-confirm')?.click())
    await expect(confirmed).resolves.toEqual({ id: 7 })

    /** Request with a message and string args, cancelled. */
    let cancelled: Promise<unknown> | undefined
    await flush(() => {
      cancelled = openAppDialog({ dialog: 'warn', title: 'Warning', message: 'Careful', args: 'x' })
    })
    expect(byTestId(root, 'dialog-body')?.textContent).toBe('Careful')
    await flush(() => byTestId(root, 'dialog-cancel')?.click())
    await expect(cancelled).resolves.toBeNull()

    /** Request with string args and no message. */
    let stringArgs: Promise<unknown> | undefined
    await flush(() => {
      stringArgs = openAppDialog({ dialog: 'note', args: 'plain' })
    })
    expect(byTestId(root, 'dialog-body')?.textContent).toBe('plain')
    await flush(() => byTestId(root, 'dialog-confirm')?.click())
    await expect(stringArgs).resolves.toBe('plain')

    /** Request without args, confirmed to `true`. */
    let bare: Promise<unknown> | undefined
    await flush(() => {
      bare = openAppDialog({ dialog: 'ok' })
    })
    expect(byTestId(root, 'dialog-body')?.textContent).toBe('')
    await flush(() => byTestId(root, 'dialog-confirm')?.click())
    await expect(bare).resolves.toBe(true)
  })

  it('stops answering app dialog requests after unmount', async () => {
    const root = await render(<ShellDialogHostProvider />)
    await root.unmount()
    mounted.pop()
    await expect(openAppDialog({ dialog: 'gone' })).resolves.toBeNull()
  })
})
