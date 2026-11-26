import { act, useRef } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { gsap } from 'gsap'
import { MotionEngine, MotionTrigger, type IMotionSpec } from '../src/motion/presets.ts'
import { useWaapiMotion } from '../src/motion/runtime-waapi.ts'
import { useGsapMotion } from '../src/motion/runtime-gsap.ts'
import { mountReact, type IMountedTestRoot } from './helpers/react-mount.ts'

/** Active mounted React roots cleaned up after each test. */
const mountedRoots: IMountedTestRoot[] = []

/** Saved native `window.matchMedia` function restored after reduced-motion assertions. */
const nativeMatchMedia = window.matchMedia

afterEach(async () => {
  window.matchMedia = nativeMatchMedia
  vi.restoreAllMocks()
  while (mountedRoots.length > 0) {
    /** Most recently mounted React root handle. */
    const root = mountedRoots.pop()
    if (root !== undefined) await root.unmount()
  }
})

/** Props accepted by `MotionTargetBox`. */
type IMotionTargetBoxProps = {
  readonly engine: MotionEngine
  readonly spec: IMotionSpec
  readonly stateKey?: unknown
  readonly onElement?: (el: HTMLDivElement | null) => void
}

/** Single-component harness attaching either WAAPI or GSAP motion hook to a visible box. */
function MotionTargetBox(props: IMotionTargetBoxProps) {
  /** Target box ref animated by the active engine. */
  const boxRef = useRef<HTMLDivElement | null>(null)
  if (props.engine === MotionEngine.gsap) {
    useGsapMotion(boxRef, props.spec, props.stateKey)
  } else {
    useWaapiMotion(boxRef, props.spec, props.stateKey)
  }

  return (
    <div
      ref={(node) => {
        boxRef.current = node
        if (node !== null) props.onElement?.(node)
      }}
      data-testid="motion-box"
      style={{ width: 120, height: 80 }}
    >
      Animated
    </div>
  )
}

/** Polls until `predicate()` returns true or timeout elapses (for async IntersectionObserver). */
async function waitUntil(predicate: () => boolean, timeoutMs = 600): Promise<void> {
  /** Deadline timestamp in ms. */
  const deadline = Date.now() + timeoutMs
  while (!predicate()) {
    if (Date.now() > deadline) break
    await new Promise((resolve) => setTimeout(resolve, 15))
  }
}

/** Shared no-op callback used by mocked `MediaQueryList` objects. */
function noop(): void {}

/** Shared false-returning callback used by mocked `MediaQueryList.dispatchEvent`. */
function returnFalse(): boolean {
  return false
}

/** Overrides `window.matchMedia` so `(prefers-reduced-motion: reduce)` reports `reduced`. */
function mockReducedMotion(reduced: boolean): void {
  window.matchMedia = ((query: string) => {
    /** Native media query result for non-reduced-motion queries. */
    const nativeMql = Reflect.apply(nativeMatchMedia, window, [query]) as MediaQueryList
    if (query !== '(prefers-reduced-motion: reduce)') return nativeMql
    return {
      ...nativeMql,
      media: query,
      matches: reduced,
      addEventListener: noop,
      removeEventListener: noop,
      addListener: noop,
      removeListener: noop,
      dispatchEvent: returnFalse
    } as unknown as MediaQueryList
  }) as typeof window.matchMedia
}

/** Runs all 6 motion triggers (`enter`, `exit`, `hover`, `press`, `inView`, `state`) for one engine. */
async function verifyAllSixTriggers(engine: MotionEngine): Promise<void> {
  mockReducedMotion(false)
  /** Spy verifying the chosen runtime engine actually executes animations. */
  const waapiSpy = vi.spyOn(Element.prototype, 'animate')
  const gsapFromToSpy = vi.spyOn(gsap, 'fromTo')
  const gsapToSpy = vi.spyOn(gsap, 'to')

  /** 1. `enter` trigger fires on mount and `exit` trigger fires on unmount. */
  let capturedEl: HTMLDivElement | null = null
  /** Stable spec combining `enter` and `exit`. */
  const enterExitSpec: IMotionSpec = {
    engine,
    preset: 'fade',
    trigger: [MotionTrigger.enter, MotionTrigger.exit],
    duration: 40
  }
  const enterMounted = await mountReact(
    <MotionTargetBox
      engine={engine}
      spec={enterExitSpec}
      onElement={(el) => {
        capturedEl = el
      }}
    />
  )
  expect(capturedEl).not.toBeNull()
  expect(capturedEl!.dataset.motionEngine).toBe(engine)
  expect(capturedEl!.dataset.motionTrigger).toBe(MotionTrigger.enter)
  expect(capturedEl!.dataset.motionReduced).toBe('false')
  expect(Number(capturedEl!.dataset.motionRan)).toBeGreaterThanOrEqual(1)

  /** Unmounting fires `exit` trigger on the same DOM element. */
  const runsBeforeExit = Number(capturedEl!.dataset.motionRan)
  await enterMounted.unmount()
  expect(capturedEl!.dataset.motionTrigger).toBe(MotionTrigger.exit)
  expect(Number(capturedEl!.dataset.motionRan)).toBeGreaterThan(runsBeforeExit)

  /** 2 & 3. `hover` and `press` triggers respond to pointer enter/leave and down/up. */
  const interactionSpec: IMotionSpec = {
    engine,
    preset: 'pop',
    trigger: [MotionTrigger.hover, MotionTrigger.press],
    duration: 40
  }
  const interMounted = await mountReact(<MotionTargetBox engine={engine} spec={interactionSpec} />)
  mountedRoots.push(interMounted)
  /** Interactive animated element. */
  const interEl = interMounted.container.querySelector<HTMLDivElement>(
    '[data-testid="motion-box"]'
  )!

  interEl.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }))
  expect(interEl.dataset.motionTrigger).toBe(MotionTrigger.hover)
  /** Run count after hover enter. */
  const afterHoverEnter = Number(interEl.dataset.motionRan)
  interEl.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }))
  expect(Number(interEl.dataset.motionRan)).toBeGreaterThan(afterHoverEnter)

  interEl.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  expect(interEl.dataset.motionTrigger).toBe(MotionTrigger.press)
  /** Run count after press down. */
  const afterPressDown = Number(interEl.dataset.motionRan)
  interEl.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
  expect(Number(interEl.dataset.motionRan)).toBeGreaterThan(afterPressDown)

  /** 4. `inView` trigger fires via real Chromium IntersectionObserver. */
  const inViewSpec: IMotionSpec = {
    engine,
    preset: 'slideUp',
    trigger: MotionTrigger.inView,
    threshold: 0.1,
    duration: 40
  }
  const inViewMounted = await mountReact(<MotionTargetBox engine={engine} spec={inViewSpec} />)
  mountedRoots.push(inViewMounted)
  /** Element observed by `IntersectionObserver`. */
  const inViewEl = inViewMounted.container.querySelector<HTMLDivElement>(
    '[data-testid="motion-box"]'
  )!
  await waitUntil(() => inViewEl.dataset.motionTrigger === MotionTrigger.inView)
  expect(inViewEl.dataset.motionTrigger).toBe(MotionTrigger.inView)
  expect(Number(inViewEl.dataset.motionRan)).toBeGreaterThanOrEqual(1)

  /** 5. `state` trigger fires only when `stateKey` changes after initial mount. */
  const stateSpec: IMotionSpec = {
    engine,
    preset: 'scale',
    trigger: MotionTrigger.state,
    duration: 40
  }
  const stateMounted = await mountReact(
    <MotionTargetBox engine={engine} spec={stateSpec} stateKey="idle" />
  )
  mountedRoots.push(stateMounted)
  /** Element driven by reactive `stateKey`. */
  const stateEl = stateMounted.container.querySelector<HTMLDivElement>(
    '[data-testid="motion-box"]'
  )!
  expect(stateEl.dataset.motionRan).toBeUndefined()

  await act(async () => {
    await stateMounted.rerender(
      <MotionTargetBox engine={engine} spec={stateSpec} stateKey="active" />
    )
  })
  expect(stateEl.dataset.motionTrigger).toBe(MotionTrigger.state)
  expect(Number(stateEl.dataset.motionRan)).toBe(1)

  if (engine === MotionEngine.waapi) {
    expect(waapiSpy).toHaveBeenCalled()
    expect(gsapFromToSpy).not.toHaveBeenCalled()
  } else {
    expect(gsapFromToSpy.mock.calls.length + gsapToSpy.mock.calls.length).toBeGreaterThan(0)
  }
}

describe('WAAPI and GSAP motion runtimes and reduced-motion degradation', () => {
  it('supports all six triggers (enter, exit, hover, press, inView, state) with WAAPI', async () => {
    await verifyAllSixTriggers(MotionEngine.waapi)
  })

  it('supports all six triggers (enter, exit, hover, press, inView, state) with GSAP', async () => {
    await verifyAllSixTriggers(MotionEngine.gsap)
  })

  it('skips playback and snaps final styles under prefers-reduced-motion for both WAAPI and GSAP', async () => {
    mockReducedMotion(true)
    /** Engine spies verifying neither WAAPI nor GSAP starts an animation. */
    const waapiSpy = vi.spyOn(Element.prototype, 'animate')
    const gsapFromToSpy = vi.spyOn(gsap, 'fromTo')
    const gsapToSpy = vi.spyOn(gsap, 'to')
    const gsapTimelineSpy = vi.spyOn(gsap, 'timeline')

    /** WAAPI reduced-motion mount. */
    const waapiSpec: IMotionSpec = {
      engine: MotionEngine.waapi,
      preset: 'fade',
      trigger: MotionTrigger.enter
    }
    const waapiMounted = await mountReact(
      <MotionTargetBox engine={MotionEngine.waapi} spec={waapiSpec} />
    )
    mountedRoots.push(waapiMounted)
    const waapiEl = waapiMounted.container.querySelector<HTMLDivElement>(
      '[data-testid="motion-box"]'
    )!
    expect(waapiEl.dataset.motionReduced).toBe('true')
    expect(waapiEl.style.opacity).toBe('1')
    expect(waapiSpy).not.toHaveBeenCalled()

    /** GSAP reduced-motion mount. */
    const gsapSpec: IMotionSpec = {
      engine: MotionEngine.gsap,
      preset: 'fade',
      trigger: MotionTrigger.enter
    }
    const gsapMounted = await mountReact(
      <MotionTargetBox engine={MotionEngine.gsap} spec={gsapSpec} />
    )
    mountedRoots.push(gsapMounted)
    const gsapEl = gsapMounted.container.querySelector<HTMLDivElement>(
      '[data-testid="motion-box"]'
    )!
    expect(gsapEl.dataset.motionReduced).toBe('true')
    expect(gsapEl.style.opacity).toBe('1')
    expect(gsapFromToSpy).not.toHaveBeenCalled()
    expect(gsapToSpy).not.toHaveBeenCalled()
    expect(gsapTimelineSpy).not.toHaveBeenCalled()
  })
})
