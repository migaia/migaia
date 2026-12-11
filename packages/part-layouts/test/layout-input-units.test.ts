/**
 * Input and placement helpers of the layout parts, driven directly: pointer capture of a drag
 * session, splitter bounds and key steps, region placement styles, cell trading of movable regions,
 * the move-handle input, and the grid-track size a scale region writes on its container.
 */
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import {
  createLayoutController,
  DEFAULT_ASIDE_WIDTH,
  DEFAULT_SIDEBAR_WIDTH,
  SplitterDragSession,
  type ILayoutSnapshot,
  type ISplitterResizeDetail
} from '../src/index.ts'
import { sameStringList, setToCollapsedRecord } from '../src/focus.ts'
import {
  disposeMoveDrag,
  handleMoveKeyDown,
  moveDragCleanup,
  moveTargetOf,
  noteDragLeave,
  noteDragOver,
  RegionMoveSession,
  startMoveDrag
} from '../src/region-move-input.ts'
import {
  moveGroupFor,
  moveKeyParts,
  RegionMoveGroup,
  releaseMoveGroup,
  splitCellClasses,
  type IMoveMember
} from '../src/region-move.ts'
import { attachRegionElement, buildRegionStyle, regionSurfaceClass } from '../src/region-style.ts'
import {
  applyTrackSize,
  handleScaleKeyDown,
  type IScaleState,
  keyedScaleSize,
  measureRegion,
  ownSizeStyle,
  scaleAxisOptions,
  spannedTracks,
  startScaleDrag
} from '../src/scale-region-input.ts'
import {
  createDragCleanup,
  handleSplitterKeyDown,
  readSplitterBounds,
  startSplitterDrag
} from '../src/splitter-input.ts'
import { mountDom, unmountDom, type IMountedDom } from './helpers/jsdom.ts'

/** Computed style values a stubbed `getComputedStyle` returns per element. */
type IStubStyle = Partial<
  Pick<
    CSSStyleDeclaration,
    'gridColumnStart' | 'gridColumnEnd' | 'gridRowStart' | 'gridRowEnd' | 'columnGap' | 'rowGap'
  >
>

/** Pointer capture calls recorded by `captureTarget`. */
type ICaptureLog = { readonly calls: string[] }

/** JSDOM windows mounted by a test, unmounted after it. */
const mounted: IMountedDom[] = []

/** Stubbed computed styles, keyed by element. */
const stubStyles = new Map<unknown, IStubStyle>()

afterEach(() => {
  for (const dom of mounted.splice(0)) unmountDom(dom)
  stubStyles.clear()
  delete (globalThis as Record<string, unknown>).getComputedStyle
})

/** Mounts a JSDOM window for the current test. */
function useDom(): IMountedDom {
  /** Mounted window. */
  const dom = mountDom()
  mounted.push(dom)
  return dom
}

/** Installs a `getComputedStyle` that answers from `stubStyles`. */
function stubComputedStyle(): void {
  ;(globalThis as Record<string, unknown>).getComputedStyle = (el: unknown) =>
    stubStyles.get(el) ?? {}
}

/** A capture target that logs capture calls; `throwing` makes every call throw. */
function captureTarget(log: ICaptureLog, throwing: boolean, captured: boolean): HTMLElement {
  return {
    setPointerCapture: (id: number) => {
      log.calls.push(`set:${id}`)
      if (throwing) throw new Error('no active pointer')
    },
    hasPointerCapture: () => captured,
    releasePointerCapture: (id: number) => {
      log.calls.push(`release:${id}`)
      if (throwing) throw new Error('no active pointer')
    }
  } as unknown as HTMLElement
}

/** A React-like keyboard event for `key` that records `preventDefault`. */
function keyEvent(key: string): ReactKeyboardEvent<HTMLDivElement> & { prevented: boolean } {
  /** Event under construction. */
  const event = {
    key,
    prevented: false,
    preventDefault: () => {
      event.prevented = true
    }
  }
  return event as unknown as ReactKeyboardEvent<HTMLDivElement> & { prevented: boolean }
}

/** A React-like pointer event pressed with `button` on `currentTarget`. */
function pointerEvent(
  button: number,
  currentTarget: unknown,
  extra: Record<string, unknown> = {}
): ReactPointerEvent<HTMLDivElement> {
  return {
    button,
    clientX: 100,
    clientY: 50,
    currentTarget,
    preventDefault: () => undefined,
    ...extra
  } as unknown as ReactPointerEvent<HTMLDivElement>
}

/** A movable region member in `scope` that logs the cells it is told it holds. */
function member(regionId: string, scope: unknown, log: string[]): IMoveMember {
  return {
    regionId,
    cellClass: `cell-${regionId}`,
    scope,
    moved: (cell: string) => log.push(`${regionId}<-${cell}`)
  }
}

describe('SplitterDragSession pointer capture', () => {
  it('captures and releases the pointer, tolerating capture failures and repeated disposal', () => {
    /** Window delivering pointer events. */
    const dom = useDom()
    /** Capture calls. */
    const log: ICaptureLog = { calls: [] }
    /** Sizes reported. */
    const sizes: number[] = []
    /** Session holding pointer 7. */
    const session = new SplitterDragSession({
      startCoord: 0,
      startSize: 100,
      pointerId: 7,
      captureTarget: captureTarget(log, false, true),
      onSize: (size) => sizes.push(size)
    })
    dom.window.dispatchEvent(new dom.window.MouseEvent('pointermove', { clientX: 15 }))
    dom.window.dispatchEvent(new dom.window.Event('pointercancel'))
    dom.window.dispatchEvent(new dom.window.MouseEvent('pointermove', { clientX: 40 }))
    session.handleEvent(new dom.window.MouseEvent('pointermove', { clientX: 40 }))
    session.dispose()
    expect(sizes).toEqual([115])
    expect(log.calls).toEqual(['set:7', 'release:7'])

    /** Capture calls of a target that rejects capture. */
    const failing: ICaptureLog = { calls: [] }
    new SplitterDragSession({
      startCoord: 0,
      startSize: 0,
      pointerId: 3,
      captureTarget: captureTarget(failing, true, true),
      onSize: () => undefined
    }).dispose()
    expect(failing.calls).toEqual(['set:3', 'release:3'])

    /** Capture calls of a target that no longer holds the pointer. */
    const released: ICaptureLog = { calls: [] }
    new SplitterDragSession({
      startCoord: 0,
      startSize: 0,
      pointerId: 4,
      captureTarget: captureTarget(released, false, false),
      onSize: () => undefined
    }).dispose()
    expect(released.calls).toEqual(['set:4'])
  })

  it('skips capture on targets without the pointer capture API and works without a window', () => {
    /** Plain object without capture methods. */
    const bare = {} as HTMLElement
    /** Headless session. */
    const session = new SplitterDragSession({
      startCoord: 0,
      startSize: 10,
      pointerId: 1,
      captureTarget: bare,
      onSize: () => undefined
    })
    expect(() => session.dispose()).not.toThrow()
  })
})

describe('splitter input', () => {
  it('reads bounds from a snapshot or defaults, and hides a sidebar in drawer or collapsed state', () => {
    expect(readSplitterBounds(undefined, 'sidebar')).toEqual({
      minWidth: 140,
      maxWidth: 420,
      currentWidth: DEFAULT_SIDEBAR_WIDTH,
      isHidden: false
    })
    expect(readSplitterBounds(undefined, 'aside').currentWidth).toBe(DEFAULT_SIDEBAR_WIDTH)
    /** Snapshot of a fresh controller. */
    const base = createLayoutController().getSnapshot()
    expect(readSplitterBounds(base, 'aside').currentWidth).toBe(DEFAULT_ASIDE_WIDTH)
    expect(readSplitterBounds(base, 'sidebar').isHidden).toBe(false)
    expect(readSplitterBounds({ ...base, drawerMode: true }, 'sidebar').isHidden).toBe(true)
    expect(readSplitterBounds({ ...base, drawerOpen: true }, 'sidebar').isHidden).toBe(true)
    /** Snapshot with a collapsed sidebar. */
    const collapsed: ILayoutSnapshot = { ...base, collapsed: { ...base.collapsed, sidebar: true } }
    expect(readSplitterBounds(collapsed, 'sidebar').isHidden).toBe(true)
    expect(readSplitterBounds(collapsed, 'aside').isHidden).toBe(false)
  })

  it('steps the width with arrows, jumps with Home/End and ignores other keys or no controller', () => {
    /** Controller resized by the keys. */
    const controller = createLayoutController()
    /** Reported resizes. */
    const resized: ISplitterResizeDetail[] = []
    /** Resize handler. */
    const onResize = (detail: ISplitterResizeDetail): number => resized.push(detail)
    /** Event of an unrelated key. */
    const tab = keyEvent('Tab')
    handleSplitterKeyDown(tab, controller, 'sidebar', 20, 140, 420, onResize)
    expect(tab.prevented).toBe(false)
    /** Event without a controller. */
    const detached = keyEvent('ArrowRight')
    handleSplitterKeyDown(detached, undefined, 'sidebar', 20, 140, 420, onResize)
    expect(detached.prevented).toBe(false)
    for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowLeft', 'Home', 'End']) {
      /** Event of a resizing key. */
      const event = keyEvent(key)
      handleSplitterKeyDown(event, controller, 'sidebar', 20, 140, 420, onResize)
      expect(event.prevented, key).toBe(true)
    }
    handleSplitterKeyDown(keyEvent('Home'), controller, 'sidebar', 20, 140, 420, undefined)
    expect(resized.map((detail) => detail.width)).toEqual([260, 240, 220, 140, 420])
    expect(controller.getSize('sidebar')).toBe(140)
  })

  it('starts a drag only for the primary button with a controller and disposes it on cleanup', () => {
    /** Window delivering pointer events. */
    const dom = useDom()
    /** Controller resized by the drag. */
    const controller = createLayoutController()
    /** Holder of the active drag. */
    const dragRef: { current: SplitterDragSession | null } = { current: null }
    /** Separator element. */
    const separator = dom.window.document.createElement('div')
    startSplitterDrag(pointerEvent(2, separator), controller, 'sidebar', dragRef, undefined)
    startSplitterDrag(pointerEvent(0, separator), undefined, 'sidebar', dragRef, undefined)
    expect(dragRef.current).toBeNull()
    startSplitterDrag(pointerEvent(0, separator), controller, 'sidebar', dragRef, undefined)
    expect(dragRef.current).not.toBeNull()
    dom.window.dispatchEvent(new dom.window.MouseEvent('pointermove', { clientX: 130 }))
    expect(controller.getSize('sidebar')).toBe(270)
    createDragCleanup(dragRef)()
    expect(dragRef.current).toBeNull()
    createDragCleanup(dragRef)()
    dom.window.dispatchEvent(new dom.window.MouseEvent('pointermove', { clientX: 200 }))
    expect(controller.getSize('sidebar')).toBe(270)
  })
})

describe('region placement', () => {
  it('positions each region, overlays a drawer sidebar and keeps base styles last', () => {
    /** Snapshot of a fresh controller. */
    const snapshot = createLayoutController().getSnapshot()
    expect(buildRegionStyle('header', { color: 'red' }, snapshot, undefined, false)).toEqual({
      order: 0,
      flex: '0 0 100%',
      width: '100%',
      color: 'red'
    })
    expect(buildRegionStyle('footer', undefined, undefined, undefined, false).order).toBe(5)
    expect(buildRegionStyle('sidebar', undefined, undefined, 180, false).width).toBe('180px')
    expect(buildRegionStyle('sidebar', undefined, undefined, undefined, true)).toMatchObject({
      position: 'absolute',
      width: `${DEFAULT_SIDEBAR_WIDTH}px`
    })
    expect(buildRegionStyle('aside', undefined, snapshot, 99, false).width).toBe('220px')
    expect(buildRegionStyle('aside', undefined, undefined, 99, false).width).toBe('99px')
    expect(buildRegionStyle('aside', undefined, undefined, undefined, false).width).toBe('220px')
    expect(buildRegionStyle('main', { flex: 'none' }, undefined, undefined, false)).toEqual({
      order: 3,
      flex: 'none',
      minWidth: 0
    })
  })

  it('picks surface classes per region and registers elements only when both sides exist', () => {
    expect(regionSurfaceClass('header', false)).toBe('border-b bg-card')
    expect(regionSurfaceClass('footer', false)).toBe('border-t bg-card')
    expect(regionSurfaceClass('sidebar', true)).toBe('border-r bg-card shadow-lg')
    expect(regionSurfaceClass('sidebar', false)).toBe('border-r bg-muted/20')
    expect(regionSurfaceClass('aside', false)).toBe('border-l bg-muted/10')
    expect(regionSurfaceClass('main', false)).toBe('bg-background')
    /** Window owning the element. */
    const dom = useDom()
    /** Controller receiving the element. */
    const controller = createLayoutController()
    /** Region element. */
    const el = dom.window.document.createElement('div')
    expect(attachRegionElement(undefined, 'main', el)).toBeUndefined()
    expect(attachRegionElement(controller, 'main', null)).toBeUndefined()
    /** Disposer of the registration. */
    const dispose = attachRegionElement(controller, 'main', el)
    expect(controller.getSnapshot().registeredRegions).toEqual(['main'])
    dispose?.()
    expect(controller.getSnapshot().registeredRegions).toEqual([])
  })

  it('compares region lists and lists canonical plus collapsed custom regions', () => {
    expect(sameStringList(['a'], ['a', 'b'])).toBe(false)
    expect(sameStringList(['a', 'b'], ['a', 'c'])).toBe(false)
    expect(sameStringList(['a', 'b'], ['a', 'b'])).toBe(true)
    expect(setToCollapsedRecord(new Set(['tools', 'main']))).toEqual({
      header: false,
      sidebar: false,
      main: true,
      aside: false,
      footer: false,
      tools: true
    })
  })
})

describe('movable region cells', () => {
  it('splits cell classes from the rest and parses grid keys', () => {
    expect(splitCellClasses(undefined)).toEqual({ cell: '', rest: '' })
    expect(splitCellClasses('  p-2  md:col-start-3 row-span-2  ')).toEqual({
      cell: 'md:col-start-3 row-span-2',
      rest: 'p-2'
    })
    expect(moveKeyParts(undefined)).toBeUndefined()
    expect(moveKeyParts('nogrid')).toBeUndefined()
    expect(moveKeyParts('/a')).toBeUndefined()
    expect(moveKeyParts('grid/')).toBeUndefined()
    expect(moveKeyParts('app/grid/a')).toEqual({ group: 'app/grid', id: 'a' })
    expect(moveTargetOf('grid')).toBeUndefined()
    expect(moveTargetOf('grid/a')).toEqual({ groupKey: 'grid', id: 'a' })
  })

  it('refuses trades with itself, absent regions or another container, and moves along reading order', () => {
    /** Group under test. */
    const group = new RegionMoveGroup('unit-swap')
    /** Moves reported to the regions. */
    const log: string[] = []
    /** Shared container. */
    const scope = {}
    /** Region `a`. */
    const a = member('a', scope, log)
    group.register('a', a)
    group.register('b', member('b', scope, log))
    group.register('x', member('x', {}, log))
    expect(group.swap('a', 'a')).toBe(false)
    expect(group.swap('a', 'zz')).toBe(false)
    expect(group.swap('a', 'x')).toBe(false)
    expect(group.moveBy('zz', 1)).toBe(false)
    expect(group.moveBy('a', -1)).toBe(false)
    expect(group.moveBy('a', 1)).toBe(true)
    expect(log).toEqual(['a<-b', 'b<-a'])
    expect(group.cellClassOf('a')).toBe('cell-b')
    expect(group.cellClassOf('zz')).toBeUndefined()
    expect(group.swap('b', 'a')).toBe(true)
    expect(group.cellClassOf('a')).toBe('cell-a')
    group.unregister('a', member('a', scope, log))
    expect(group.cellClassOf('a')).toBe('cell-a')
    group.unregister('a', a)
    expect(group.cellClassOf('a')).toBeUndefined()
  })

  it('drops the drop target on leave and on cancel, and forgets the dragged region when it unmounts', () => {
    /** Group under test. */
    const group = new RegionMoveGroup('unit-drag')
    /** Moves reported. */
    const log: string[] = []
    /** Shared container. */
    const scope = {}
    /** Region `a`. */
    const a = member('a', scope, log)
    group.register('a', a)
    group.register('b', member('b', scope, log))
    group.dragOver('b')
    group.endDrag()
    expect(log).toEqual([])
    group.beginDrag('a')
    group.dragOver('b')
    group.dragLeave('a')
    group.dragLeave('b')
    group.endDrag()
    expect(log).toEqual([])
    group.beginDrag('a')
    group.dragOver('b')
    group.cancelDrag()
    group.endDrag()
    expect(log).toEqual([])
    group.beginDrag('a')
    group.unregister('a', a)
    group.dragOver('b')
    group.endDrag()
    expect(log).toEqual([])
  })

  it('keeps a group while it is used and forgets it once idle', () => {
    /** Group opened by key. */
    const group = moveGroupFor('unit-idle')
    expect(moveGroupFor('unit-idle')).toBe(group)
    /** Removes the listener. */
    const unsubscribe = group.subscribe(() => undefined)
    releaseMoveGroup('unit-idle')
    expect(moveGroupFor('unit-idle')).toBe(group)
    unsubscribe()
    expect(group.idle).toBe(true)
    releaseMoveGroup('unit-idle')
    expect(moveGroupFor('unit-idle')).not.toBe(group)
    releaseMoveGroup('unit-never-opened')
  })

  it('wires handle keys, primary-button drags and pointer notes to the group', () => {
    /** Window delivering pointer events. */
    const dom = useDom()
    /** Target of region `a`. */
    const target = { groupKey: 'unit-input', id: 'a' }
    /** Group of the target. */
    const group = moveGroupFor('unit-input')
    /** Moves reported. */
    const log: string[] = []
    /** Shared container. */
    const scope = {}
    group.register('a', member('a', scope, log))
    group.register('b', member('b', scope, log))
    /** Event of a non-move key. */
    const enter = keyEvent('Enter')
    handleMoveKeyDown(enter, target)
    expect(enter.prevented).toBe(false)
    /** Event of a move key. */
    const down = keyEvent('ArrowDown')
    handleMoveKeyDown(down, target)
    expect(down.prevented).toBe(true)
    expect(log).toEqual(['a<-b', 'b<-a'])

    /** Holder of the active handle drag. */
    const sessionRef: { current: RegionMoveSession | null } = { current: null }
    /** Handle element. */
    const handleEl = dom.window.document.createElement('button')
    startMoveDrag(pointerEvent(1, handleEl), target, sessionRef)
    expect(sessionRef.current).toBeNull()
    startMoveDrag(pointerEvent(0, { ownerDocument: { defaultView: null } }), target, sessionRef)
    expect(sessionRef.current).toBeNull()
    startMoveDrag(pointerEvent(0, handleEl), target, sessionRef)
    expect(sessionRef.current).not.toBeNull()
    noteDragOver(undefined)
    noteDragOver({ groupKey: 'unit-input', id: 'b' })
    dom.window.dispatchEvent(new dom.window.Event('pointercancel'))
    expect(log).toHaveLength(2)

    startMoveDrag(pointerEvent(0, handleEl), target, sessionRef)
    noteDragOver({ groupKey: 'unit-input', id: 'b' })
    noteDragLeave(undefined)
    noteDragLeave({ groupKey: 'unit-input', id: 'b' })
    dom.window.dispatchEvent(new dom.window.Event('pointerup'))
    expect(log).toHaveLength(2)

    startMoveDrag(pointerEvent(0, handleEl), target, sessionRef)
    noteDragOver({ groupKey: 'unit-input', id: 'b' })
    moveDragCleanup(sessionRef)()
    expect(sessionRef.current).toBeNull()
    dom.window.dispatchEvent(new dom.window.Event('pointerup'))
    expect(log).toHaveLength(2)
    disposeMoveDrag(sessionRef)
    group.endDrag()
    expect(log).toEqual(['a<-b', 'b<-a', 'a<-a', 'b<-b'])
  })
})

describe('scale region sizing', () => {
  it('resolves axis options, keys per axis and edge, and the own size style', () => {
    expect(scaleAxisOptions({ axis: 'y', minHeight: 5, maxHeight: 9, step: -1 })).toEqual({
      axis: 'y',
      edge: 'end',
      min: 5,
      max: 9,
      step: 10,
      storageKey: undefined
    })
    /** Vertical options with the separator at the start edge. */
    const yStart = scaleAxisOptions({ axis: 'y', edge: 'start', step: 4, minHeight: 1 })
    expect(keyedScaleSize('ArrowUp', 10, yStart)).toBe(14)
    expect(keyedScaleSize('ArrowDown', 10, yStart)).toBe(6)
    /** Vertical options with the separator at the end edge. */
    const yEnd = scaleAxisOptions({ axis: 'y', step: 4 })
    expect(keyedScaleSize('ArrowDown', 10, yEnd)).toBe(14)
    expect(keyedScaleSize('ArrowUp', 10, yEnd)).toBe(6)
    expect(keyedScaleSize('Home', 10, yStart)).toBe(1)
    expect(keyedScaleSize('End', 10, yStart)).toBeUndefined()
    expect(keyedScaleSize('PageUp', 10, yStart)).toBeUndefined()
    expect(ownSizeStyle('x', 30, '--cols')).toBeUndefined()
    expect(ownSizeStyle('x', undefined, undefined)).toBeUndefined()
    expect(ownSizeStyle('y', 30, undefined)).toEqual({ height: '30px' })
    expect(measureRegion(null, 'x')).toBe(0)
  })

  it('resizes from separator keys, remembering the size under its key, and ignores other keys', () => {
    /** Window whose storage remembers the size. */
    const dom = useDom()
    /** States set by the key handler. */
    const states: IScaleState[] = []
    /** Reported widths. */
    const widths: number[] = []
    /** Horizontal options with a storage key. */
    const options = scaleAxisOptions({ storageKey: 'unit/scale', step: 5, maxWidth: 108 })
    /** Event of an unrelated key. */
    const tab = keyEvent('Tab')
    handleScaleKeyDown(tab, 100, options, (next) => states.push(next as IScaleState), undefined)
    expect(tab.prevented).toBe(false)
    expect(states).toEqual([])
    /** Event of a growing key. */
    const right = keyEvent('ArrowRight')
    handleScaleKeyDown(
      right,
      100,
      options,
      (next) => states.push(next as IScaleState),
      (detail) => widths.push(detail.width)
    )
    handleScaleKeyDown(
      keyEvent('ArrowRight'),
      105,
      options,
      (next) => states.push(next as IScaleState),
      undefined
    )
    expect(right.prevented).toBe(true)
    expect(states).toEqual([
      { key: 'unit/scale', size: 105 },
      { key: 'unit/scale', size: 108 }
    ])
    expect(widths).toEqual([105])
    expect(JSON.parse(dom.window.localStorage.getItem('partom:layout:unit/scale') ?? '{}')).toEqual(
      {
        sizes: { size: 108 }
      }
    )
  })

  it('starts a vertical drag only on the primary button and passes bounds through', () => {
    /** Window delivering pointer events. */
    const dom = useDom()
    /** Holder of the active drag. */
    const dragRef: { current: SplitterDragSession | null } = { current: null }
    /** Sizes committed. */
    const sizes: number[] = []
    /** Vertical bounded options. */
    const options = scaleAxisOptions({ axis: 'y', minHeight: 40, maxHeight: 80 })
    /** Separator element. */
    const separator = dom.window.document.createElement('div')
    startScaleDrag(pointerEvent(2, separator), 60, options, dragRef, () => undefined, undefined)
    expect(dragRef.current).toBeNull()
    startScaleDrag(
      pointerEvent(0, separator, { pointerId: undefined }),
      60,
      options,
      dragRef,
      () => undefined,
      (detail) => sizes.push(detail.width)
    )
    dom.window.dispatchEvent(new dom.window.MouseEvent('pointermove', { clientY: 200 }))
    dom.window.dispatchEvent(new dom.window.MouseEvent('pointermove', { clientY: 0 }))
    dom.window.dispatchEvent(new dom.window.Event('pointerup'))
    expect(sizes).toEqual([80, 40])
  })

  it('counts spanned tracks from span or line placement and writes the track list on the container', () => {
    /** Window owning the grid. */
    const dom = useDom()
    stubComputedStyle()
    /** Grid container. */
    const grid = dom.window.document.createElement('div')
    /** Region inside the grid. */
    const region = dom.window.document.createElement('div')
    grid.append(region)
    stubStyles.set(region, {
      gridColumnStart: '1',
      gridColumnEnd: 'span 3',
      gridRowStart: '2',
      gridRowEnd: '4'
    })
    stubStyles.set(grid, { columnGap: '10px', rowGap: 'normal' })
    expect(spannedTracks(region, 'x')).toBe(3)
    expect(spannedTracks(region, 'y')).toBe(2)
    /** Removes the track list. */
    const cleanup = applyTrackSize(region, '--cols', 'x', 320)
    expect(grid.style.getPropertyValue('--cols')).toBe('repeat(3,100px)')
    cleanup?.()
    expect(grid.style.getPropertyValue('--cols')).toBe('')
    applyTrackSize(region, '--rows', 'y', 100)
    expect(grid.style.getPropertyValue('--rows')).toBe('repeat(2,50px)')
    stubStyles.set(region, { gridColumnStart: 'auto', gridColumnEnd: 'auto' })
    expect(spannedTracks(region, 'x')).toBe(1)
    stubStyles.set(region, { gridColumnStart: '4', gridColumnEnd: '2' })
    expect(spannedTracks(region, 'x')).toBe(1)
    expect(applyTrackSize(null, '--cols', 'x', 10)).toBeUndefined()
    expect(
      applyTrackSize(dom.window.document.createElement('div'), '--cols', 'x', 10)
    ).toBeUndefined()
    expect(applyTrackSize(region, undefined, 'x', 10)).toBeUndefined()
    expect(applyTrackSize(region, '--cols', 'x', undefined)).toBeUndefined()
  })
})
