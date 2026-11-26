import { act, useEffect, useRef, useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BehaviorController, LayerStack, type IBehaviorDismissReason } from '../src/index.ts'
import { mountReact, type IMountedTestRoot } from './helpers/react-mount.ts'

/** Active mounted React roots cleaned up after each test. */
const mountedRoots: IMountedTestRoot[] = []

afterEach(async () => {
  while (mountedRoots.length > 0) {
    /** Most recently mounted React root handle. */
    const root = mountedRoots.pop()
    if (root !== undefined) await root.unmount()
  }
})

/** Props for the interactive dialog harness testing focus trapping and trigger restoration. */
type IDialogHarnessProps = {
  readonly stack: LayerStack
  readonly escDismiss?: boolean
  readonly outsideDismiss?: boolean
  readonly onDismiss?: (reason: IBehaviorDismissReason) => void
}

/** Interactive overlay harness wiring `BehaviorController` to a React dialog container. */
function DialogHarness(props: IDialogHarnessProps) {
  /** Whether the dialog overlay is currently open. */
  const [open, setOpen] = useState(false)
  /** Dialog container element ref. */
  const dialogRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open || dialogRef.current === null) return
    /** Active behavior controller managing focus trap, focus restoration, and dismiss triggers. */
    const ctrl = new BehaviorController(dialogRef.current, {
      id: 'primary-dialog',
      stack: props.stack,
      focusTrap: true,
      returnFocus: true,
      escDismiss: props.escDismiss ?? true,
      outsideDismiss: props.outsideDismiss ?? true,
      onDismiss: (reason) => {
        props.onDismiss?.(reason)
        setOpen(false)
      }
    })
    return ctrl.dispose
  }, [open, props.stack, props.escDismiss, props.outsideDismiss, props.onDismiss])

  return (
    <div>
      <button type="button" data-testid="trigger-btn" onClick={() => setOpen(true)}>
        Open Dialog
      </button>
      {open ? (
        <div ref={dialogRef} role="dialog" aria-modal="true" data-testid="dialog-surface">
          <button type="button" data-testid="dlg-first">
            First
          </button>
          <input data-testid="dlg-middle" />
          <button type="button" data-testid="dlg-last" onClick={() => setOpen(false)}>
            Close
          </button>
        </div>
      ) : null}
    </div>
  )
}

describe('focus trap, focus restoration, layer stack order, and dismiss overrides', () => {
  it('traps Tab and Shift+Tab inside an open dialog and restores focus to the trigger on close', async () => {
    /** Dedicated layer stack isolating this test case. */
    const stack = new LayerStack(1000, 10)
    /** Mounted interactive dialog harness. */
    const mounted = await mountReact(<DialogHarness stack={stack} />)
    mountedRoots.push(mounted)

    /** Trigger button focused before opening the dialog. */
    const trigger = mounted.container.querySelector<HTMLButtonElement>(
      '[data-testid="trigger-btn"]'
    )!
    trigger.focus()
    expect(document.activeElement).toBe(trigger)

    await act(async () => {
      trigger.click()
    })

    /** First and last focusable controls inside the dialog. */
    const firstBtn = mounted.container.querySelector<HTMLButtonElement>(
      '[data-testid="dlg-first"]'
    )!
    const lastBtn = mounted.container.querySelector<HTMLButtonElement>('[data-testid="dlg-last"]')!
    expect(document.activeElement).toBe(firstBtn)

    /** Shift+Tab on the first focusable wraps to the last focusable inside the dialog. */
    const shiftTab = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true
    })
    document.dispatchEvent(shiftTab)
    expect(shiftTab.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(lastBtn)

    /** Forward Tab on the last focusable wraps back to the first focusable inside the dialog. */
    const forwardTab = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true
    })
    document.dispatchEvent(forwardTab)
    expect(forwardTab.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(firstBtn)

    /** Closing the dialog via Escape restores focus to the trigger button. */
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(mounted.container.querySelector('[data-testid="dialog-surface"]')).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })

  it('closes two stacked overlays in LIFO order for both Escape and outside pointerdown', () => {
    /** Isolated layer stack for deterministic z-index assertions. */
    const stack = new LayerStack(1000, 10)
    /** Outer and inner overlay elements attached to `document.body`. */
    const outerEl = document.createElement('div')
    const innerEl = document.createElement('div')
    document.body.append(outerEl, innerEl)

    /** Recorded close sequence across both layers. */
    const closed: string[] = []
    /** Bottom overlay controller. */
    const bottom = new BehaviorController(outerEl, {
      id: 'layer-bottom',
      stack,
      escDismiss: true,
      outsideDismiss: true,
      onDismiss: (reason) => {
        closed.push(`bottom:${reason}`)
        bottom.dispose()
      }
    })
    /** Top overlay controller stacked above `bottom`. */
    const top = new BehaviorController(innerEl, {
      id: 'layer-top',
      stack,
      escDismiss: true,
      outsideDismiss: true,
      onDismiss: (reason) => {
        closed.push(`top:${reason}`)
        top.dispose()
      }
    })

    expect(bottom.zIndex).toBe(1000)
    expect(top.zIndex).toBe(1010)
    expect(Number(innerEl.style.zIndex)).toBeGreaterThan(Number(outerEl.style.zIndex))
    expect(stack.isTop('layer-top')).toBe(true)

    /** First Escape closes ONLY the top layer. */
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(closed).toEqual(['top:esc'])
    expect(stack.isTop('layer-bottom')).toBe(true)

    /** Subsequent outside pointerdown now closes the remaining bottom layer. */
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    expect(closed).toEqual(['top:esc', 'bottom:outside'])
    expect(stack.size()).toBe(0)

    outerEl.remove()
    innerEl.remove()
  })

  it('applies dismiss overrides independently for Escape and outside clicks', () => {
    /** Isolated layer stack for override checks. */
    const stack = new LayerStack(1000, 10)
    /** Host overlay element. */
    const surface = document.createElement('div')
    document.body.appendChild(surface)

    /** Case 1: Escape disabled, outside enabled. */
    const outsideOnlySpy = vi.fn()
    const ctrlOutsideOnly = new BehaviorController(surface, {
      id: 'outside-only',
      stack,
      escDismiss: false,
      outsideDismiss: true,
      onDismiss: outsideOnlySpy
    })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(outsideOnlySpy).toHaveBeenCalledTimes(0)
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    expect(outsideOnlySpy).toHaveBeenCalledTimes(1)
    expect(outsideOnlySpy).toHaveBeenCalledWith('outside')
    ctrlOutsideOnly.dispose()

    /** Case 2: Escape enabled, outside disabled. */
    const escOnlySpy = vi.fn()
    const ctrlEscOnly = new BehaviorController(surface, {
      id: 'esc-only',
      stack,
      escDismiss: true,
      outsideDismiss: false,
      onDismiss: escOnlySpy
    })
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    expect(escOnlySpy).toHaveBeenCalledTimes(0)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(escOnlySpy).toHaveBeenCalledTimes(1)
    expect(escOnlySpy).toHaveBeenCalledWith('esc')
    ctrlEscOnly.dispose()

    /** Case 3: Both Escape and outside disabled. */
    const lockedSpy = vi.fn()
    const ctrlLocked = new BehaviorController(surface, {
      id: 'locked',
      stack,
      escDismiss: false,
      outsideDismiss: false,
      onDismiss: lockedSpy
    })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    expect(lockedSpy).toHaveBeenCalledTimes(0)
    ctrlLocked.dispose()

    surface.remove()
  })
})
