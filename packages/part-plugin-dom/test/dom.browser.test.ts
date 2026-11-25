import { describe, expect, it, vi } from 'vitest'
import {
  BehaviorController,
  LayerStack,
  debounce,
  keyFilter,
  once,
  throttle,
  waitSchedule
} from '../src/index.ts'

describe('@migaia/part-plugin-dom browser runtime', () => {
  it('applies event modifiers (once, keyFilter, throttle, debounce) and waitSchedule', async () => {
    /** Once call spy. */
    const onceSpy = vi.fn()
    /** Wrapped single-shot handler. */
    const runOnce = once(onceSpy)
    runOnce()
    runOnce()
    expect(onceSpy).toHaveBeenCalledTimes(1)

    /** Key filter spy. */
    const keySpy = vi.fn()
    /** Enter-only wrapped handler. */
    const onEnter = keyFilter(keySpy, 'Enter')
    onEnter({ key: 'Escape' })
    onEnter({ key: 'Enter' })
    expect(keySpy).toHaveBeenCalledTimes(1)

    /** Throttle spy. */
    const thSpy = vi.fn()
    /** Throttled handler. */
    const runTh = throttle(thSpy, 500)
    runTh()
    runTh()
    expect(thSpy).toHaveBeenCalledTimes(1)

    /** Debounce spy. */
    const dbSpy = vi.fn()
    /** Debounced handler. */
    const runDb = debounce(dbSpy, 10)
    runDb()
    runDb()
    await new Promise((r) => setTimeout(r, 30))
    expect(dbSpy).toHaveBeenCalledTimes(1)

    await waitSchedule('sync')
    await waitSchedule('microtask')
    await waitSchedule('task')
  })

  it('manages LayerStack z-index ordering and BehaviorController Esc dismiss in Chromium', () => {
    /** Container element mounted in DOM. */
    const container = document.createElement('div')
    /** Focusable button inside the dialog container. */
    const btn = document.createElement('button')
    btn.textContent = 'Close'
    container.appendChild(btn)
    document.body.appendChild(container)

    /** Isolated layer stack for deterministic ordering assertions. */
    const stack = new LayerStack(1000, 10)
    /** Dismiss callback spy. */
    const onDismiss = vi.fn()
    /** Active layer behavior controller. */
    const ctrl = new BehaviorController(container, {
      id: 'dlg-1',
      escDismiss: true,
      focusTrap: true,
      onDismiss,
      stack
    })
    expect(ctrl.zIndex).toBe(1000)
    expect(stack.isTop('dlg-1')).toBe(true)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(onDismiss).toHaveBeenCalledWith('esc')
    ctrl.dispose()
    container.remove()
  })
})
