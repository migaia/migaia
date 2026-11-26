import { act, useCallback, useMemo, useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DragController,
  LongpressController,
  OutsideClickWatcher,
  SwipeController,
  debounce,
  exactFilter,
  keyFilter,
  matchesExactModifiers,
  middleOnly,
  once,
  prevent,
  selfOnly,
  stop,
  throttle,
  type IGesturePayload,
  type IHandler
} from '../src/index.ts'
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

/** Props accepted by `StableHandlerHost`. */
type IStableHandlerHostProps = {
  readonly onCaptured: (handler: IHandler) => void
  readonly onSubmit: () => void
}

/** Test host verifying composed modifier handler preserves identity across unrelated re-renders. */
function StableHandlerHost(props: IStableHandlerHostProps) {
  /** Unrelated local state incremented to force re-renders. */
  const [tick, setTick] = useState(0)
  /** Stable submit callback passed into the composed modifier chain. */
  const submit = useCallback(() => {
    props.onSubmit()
  }, [props.onSubmit])
  /** Composed modifier chain matching generated event-chain wrapping order. */
  const onKeyDown = useMemo(() => keyFilter(prevent(debounce(submit, 20)), 'Enter'), [submit])
  props.onCaptured(onKeyDown)

  return (
    <div>
      <button type="button" data-testid="rerender-btn" onClick={() => setTick(tick + 1)}>
        {tick}
      </button>
      <input data-testid="enter-input" onKeyDown={(event) => onKeyDown(event.nativeEvent)} />
    </div>
  )
}

/** Dispatches a synthetic pointer event at `(clientX, clientY)` on `target`. */
function dispatchPointer(
  target: EventTarget,
  type: string,
  clientX: number,
  clientY: number
): void {
  target.dispatchEvent(
    new PointerEvent(type, { bubbles: true, cancelable: true, clientX, clientY })
  )
}

describe('browser event modifiers and gesture controllers', () => {
  it('supports debounce, throttle, once, prevent, stop, selfOnly, keyFilter, exactFilter, middleOnly', async () => {
    /** Debounce spy verifying trailing coalescing with latest payload. */
    const debouncedSpy = vi.fn()
    /** Debounced wrapper with 25ms quiet window. */
    const runDebounced = debounce(debouncedSpy, 25)
    runDebounced('first')
    runDebounced('second')
    runDebounced('final')
    expect(debouncedSpy).toHaveBeenCalledTimes(0)
    await new Promise((resolve) => setTimeout(resolve, 45))
    expect(debouncedSpy).toHaveBeenCalledTimes(1)
    expect(debouncedSpy).toHaveBeenCalledWith('final')

    /** Throttle spy verifying leading-edge rate limiting. */
    const throttledSpy = vi.fn()
    /** Throttled wrapper with 40ms cooldown. */
    const runThrottled = throttle(throttledSpy, 40)
    runThrottled('a')
    runThrottled('b')
    expect(throttledSpy).toHaveBeenCalledTimes(1)
    await new Promise((resolve) => setTimeout(resolve, 55))
    runThrottled('c')
    expect(throttledSpy).toHaveBeenCalledTimes(2)
    expect(throttledSpy).toHaveBeenLastCalledWith('c')

    /** Single-shot spy for `once`. */
    const onceSpy = vi.fn()
    /** Once-wrapped handler. */
    const runOnce = once(onceSpy)
    runOnce(1)
    runOnce(2)
    expect(onceSpy).toHaveBeenCalledTimes(1)

    /** Real DOM parent/child elements testing `prevent`, `stop`, and `selfOnly`. */
    const parent = document.createElement('div')
    const child = document.createElement('button')
    parent.appendChild(child)
    document.body.appendChild(parent)

    /** Parent listener verifying `stop` halts bubbling. */
    const parentClickSpy = vi.fn()
    parent.addEventListener('click', parentClickSpy)
    /** Child listener wrapped with `prevent` and `stop`. */
    const childClickSpy = vi.fn()
    child.addEventListener('click', prevent(stop(childClickSpy)) as EventListener)

    /** Cancelable bubbling click dispatched on child. */
    const childClick = new MouseEvent('click', { bubbles: true, cancelable: true })
    child.dispatchEvent(childClick)
    expect(childClick.defaultPrevented).toBe(true)
    expect(childClickSpy).toHaveBeenCalledTimes(1)
    expect(parentClickSpy).toHaveBeenCalledTimes(0)

    /** Self-only spy attached to `parent`. */
    const selfSpy = vi.fn()
    parent.addEventListener('mousedown', selfOnly(selfSpy) as EventListener)
    child.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    expect(selfSpy).toHaveBeenCalledTimes(0)
    parent.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    expect(selfSpy).toHaveBeenCalledTimes(1)

    parent.remove()

    /** Key filter spy accepting only `'Escape'`. */
    const keySpy = vi.fn()
    /** Escape-only handler. */
    const onEscape = keyFilter(keySpy, 'Escape')
    onEscape(new KeyboardEvent('keydown', { key: 'Enter' }))
    onEscape(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(keySpy).toHaveBeenCalledTimes(1)

    /** Exact modifier spy requiring only `ctrl` + `shift`. */
    const exactSpy = vi.fn()
    /** Exact-filtered handler. */
    const onExact = exactFilter(exactSpy, ['ctrl', 'shift'])
    expect(matchesExactModifiers({ ctrlKey: true, shiftKey: true }, ['ctrl', 'shift'])).toBe(true)
    onExact({ ctrlKey: true, shiftKey: true, altKey: true })
    onExact({ ctrlKey: true, shiftKey: false })
    onExact({ ctrlKey: true, shiftKey: true })
    expect(exactSpy).toHaveBeenCalledTimes(1)

    /** Middle mouse button spy. */
    const middleSpy = vi.fn()
    /** Middle-only handler. */
    const onMiddle = middleOnly(middleSpy)
    onMiddle(new MouseEvent('auxclick', { button: 0 }))
    onMiddle(new MouseEvent('auxclick', { button: 2 }))
    onMiddle(new MouseEvent('auxclick', { button: 1 }))
    expect(middleSpy).toHaveBeenCalledTimes(1)
  })

  it('supports outside, longpress, swipe, drag gestures and capture/passive listener options', async () => {
    /** Target element mounted in DOM for gesture controllers. */
    const box = document.createElement('div')
    const inner = document.createElement('span')
    box.appendChild(inner)
    document.body.appendChild(box)

    /** Outside-click spy. */
    const outsideSpy = vi.fn()
    /** Active outside pointer watcher. */
    const outsideWatcher = new OutsideClickWatcher(box, outsideSpy)
    dispatchPointer(inner, 'pointerdown', 10, 10)
    expect(outsideSpy).toHaveBeenCalledTimes(0)
    dispatchPointer(document.body, 'pointerdown', 200, 200)
    expect(outsideSpy).toHaveBeenCalledTimes(1)
    outsideWatcher.dispose()
    dispatchPointer(document.body, 'pointerdown', 210, 210)
    expect(outsideSpy).toHaveBeenCalledTimes(1)

    /** Longpress spy verifying hold timer and cancellation on movement. */
    const longpressPayloads: IGesturePayload[] = []
    /** Active longpress controller with short 35ms duration. */
    const longpress = new LongpressController(box, (payload) => longpressPayloads.push(payload), {
      ms: 35,
      threshold: 8
    })
    dispatchPointer(box, 'pointerdown', 10, 10)
    dispatchPointer(box, 'pointermove', 30, 10)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(longpressPayloads).toHaveLength(0)

    dispatchPointer(box, 'pointerdown', 10, 10)
    await new Promise((resolve) => setTimeout(resolve, 55))
    expect(longpressPayloads).toHaveLength(1)
    expect(longpressPayloads[0]).toMatchObject({ x: 10, y: 10 })
    longpress.dispose()

    /** Swipe payloads captured for rightward swipe detection. */
    const swipePayloads: IGesturePayload[] = []
    /** Active swipe controller requiring rightward displacement >= 30px. */
    const swipe = new SwipeController(box, (payload) => swipePayloads.push(payload), {
      threshold: 30,
      direction: 'right'
    })
    dispatchPointer(box, 'pointerdown', 0, 0)
    dispatchPointer(box, 'pointerup', 10, 0)
    dispatchPointer(box, 'pointerdown', 100, 0)
    dispatchPointer(box, 'pointerup', 40, 0)
    dispatchPointer(box, 'pointerdown', 10, 20)
    dispatchPointer(box, 'pointerup', 80, 25)
    expect(swipePayloads).toHaveLength(1)
    expect(swipePayloads[0]).toMatchObject({ dx: 70, dy: 5, direction: 'right' })
    swipe.dispose()

    /** Drag payloads captured for move and end phases. */
    const dragPayloads: IGesturePayload[] = []
    /** Active drag controller with 5px threshold. */
    const drag = new DragController(box, (payload) => dragPayloads.push(payload), { threshold: 5 })
    dispatchPointer(box, 'pointerdown', 20, 20)
    dispatchPointer(window, 'pointermove', 22, 20)
    expect(dragPayloads).toHaveLength(0)
    dispatchPointer(window, 'pointermove', 45, 25)
    dispatchPointer(window, 'pointerup', 55, 30)
    expect(dragPayloads).toHaveLength(2)
    expect(dragPayloads[0]).toMatchObject({ phase: 'move', dx: 25, dy: 5, direction: 'right' })
    expect(dragPayloads[1]).toMatchObject({ phase: 'end', dx: 35, dy: 10, direction: 'right' })
    drag.dispose()

    /** Execution order log verifying native capture and passive listener options. */
    const order: string[] = []
    box.addEventListener('click', () => order.push('capture'), { capture: true })
    inner.addEventListener('click', () => order.push('bubble'))
    inner.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(order).toEqual(['capture', 'bubble'])

    /** Passive listener call counter verifying passive wheel listener fires cleanly. */
    let passiveDefaultPrevented = true
    box.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault()
        passiveDefaultPrevented = event.defaultPrevented
      },
      { passive: true }
    )
    box.dispatchEvent(new WheelEvent('wheel', { cancelable: true }))
    expect(passiveDefaultPrevented).toBe(false)

    box.remove()
  })

  it('composes debounce + keyFilter + prevent and keeps handler reference stable across renders', async () => {
    /** Recorded handler references across consecutive renders. */
    const capturedRefs: IHandler[] = []
    /** Submit spy verifying composed chain execution. */
    const submitSpy = vi.fn()

    /** Mounted React test host exercising `useMemo` modifier stability. */
    const mounted = await mountReact(
      <StableHandlerHost
        onCaptured={(handler) => capturedRefs.push(handler)}
        onSubmit={submitSpy}
      />
    )
    mountedRoots.push(mounted)

    /** Re-render trigger button inside the host. */
    const rerenderBtn = mounted.container.querySelector<HTMLButtonElement>(
      '[data-testid="rerender-btn"]'
    )!
    /** Input bound to the composed `keyFilter(prevent(debounce(...)))` handler. */
    const input = mounted.container.querySelector<HTMLInputElement>('[data-testid="enter-input"]')!

    await act(async () => {
      rerenderBtn.click()
    })
    await act(async () => {
      rerenderBtn.click()
    })
    await act(async () => {
      rerenderBtn.click()
    })

    expect(capturedRefs.length).toBeGreaterThanOrEqual(4)
    for (let i = 1; i < capturedRefs.length; i += 1) {
      expect(Object.is(capturedRefs[0], capturedRefs[i])).toBe(true)
    }

    /** Non-Enter key event must neither prevent default nor invoke submit. */
    const nonEnterEvent = new KeyboardEvent('keydown', {
      key: 'a',
      bubbles: true,
      cancelable: true
    })
    input.dispatchEvent(nonEnterEvent)
    expect(nonEnterEvent.defaultPrevented).toBe(false)

    /** Three rapid Enter events each prevent default synchronously and debounce to one call. */
    const enter1 = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    const enter2 = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    const enter3 = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    input.dispatchEvent(enter1)
    input.dispatchEvent(enter2)
    input.dispatchEvent(enter3)
    expect(enter1.defaultPrevented).toBe(true)
    expect(enter2.defaultPrevented).toBe(true)
    expect(enter3.defaultPrevented).toBe(true)
    expect(submitSpy).toHaveBeenCalledTimes(0)

    await new Promise((resolve) => setTimeout(resolve, 45))
    expect(submitSpy).toHaveBeenCalledTimes(1)
  })
})
