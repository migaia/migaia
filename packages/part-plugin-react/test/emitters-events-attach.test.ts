/**
 * Event attachment emission (`src/emitters/events.ts`): wrapper modifiers, gesture and observer
 * hooks with their options, `enabled` guards, template-row handler dependencies, and the plain
 * `reportAppError` call when the project has no message catalogs.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { emitStepValue, handlerProp } from '../src/emitters/events.ts'
import {
  createFixtureRoot,
  emitFixture,
  nodeBlock,
  putPage,
  putPart,
  putUnit,
  removeFixtureRoots
} from './helpers/emitters-fixture.ts'

afterEach(() => {
  removeFixtureRoots()
})

/** Minimal chain invalidating one tag; it needs no stale guard. */
const SYNC_STEPS = [{ invalidate: ['t'] }]

/** Page nodes each attaching one chain shape. */
const ATTACH_NODES: readonly Readonly<Record<string, unknown>>[] = [
  {
    id: 'wrapped',
    part: 'box',
    on: {
      click: {
        steps: SYNC_STEPS,
        modifiers: [
          { use: 'once' },
          { use: 'prevent' },
          { use: 'stop' },
          { use: 'self' },
          { use: 'key', key: 'Escape' },
          { use: 'key' },
          { use: 'exact', modifiers: ['ctrl'] },
          { use: 'exact' },
          { use: 'debounce', ms: 200 },
          { use: 'throttle' }
        ]
      }
    }
  },
  {
    id: 'guarded',
    part: 'box',
    on: {
      click: { steps: SYNC_STEPS, enabled: { store: 'ui', select: 'on' } },
      keyup: { steps: SYNC_STEPS, enabled: false }
    }
  },
  {
    id: 'gestures',
    part: 'box',
    on: {
      press: {
        steps: SYNC_STEPS,
        enabled: true,
        modifiers: [{ use: 'longpress', ms: 500, threshold: 5, direction: 'x' }, { use: 'once' }]
      },
      swipe: { steps: SYNC_STEPS },
      drag: { steps: SYNC_STEPS, modifiers: [{ use: 'drag' }] }
    }
  },
  {
    id: 'observers',
    part: 'box',
    on: {
      visible: {
        steps: SYNC_STEPS,
        enabled: true,
        options: { threshold: 0.5, rootMargin: '10px', query: '(min-width: 1px)' }
      },
      'reach-end': { steps: SYNC_STEPS },
      grow: { steps: SYNC_STEPS, source: 'resize' },
      resize: { steps: SYNC_STEPS }
    }
  },
  {
    id: 'rows',
    part: 'box',
    template: { rows: { store: 'ui', select: 'rows' } },
    children: [{ id: 'row', part: 'box', on: { click: { steps: [{ effect: 'touch' }] } } }]
  }
]

/** Writes a project without message catalogs and returns the generated page module. */
async function emitAttachPage(): Promise<string> {
  /** Fixture project root. */
  const root = createFixtureRoot()
  putPart(root, 'box', 'Box', ['press', 'resize'])
  putUnit(
    root,
    'stores',
    'ui',
    'defineStore',
    `{ initial: 'initial' }`,
    `export const initial = { on: true, rows: [] }`
  )
  putUnit(
    root,
    'effects',
    'touch',
    'defineEffect',
    `{ run: 'touch', reads: [], writes: [], resources: [] }`,
    `export async function touch() {}`
  )
  putPage(root, {
    id: 'attach',
    route: '/attach',
    root: { id: 'root', part: 'box', children: ATTACH_NODES }
  })
  return (await emitFixture(root)).file('pages/attach.tsx')
}

describe('event attachment emission', () => {
  it('wraps the handler in every modifier with its defaults, memoized with useMemo', async () => {
    /** Generated `wrapped` node. */
    const code = nodeBlock(await emitAttachPage(), 'wrapped')
    expect(code).toContain(
      'const onClick = useMemo(() => throttle(debounce(exactFilter(exactFilter('
    )
    expect(code).toContain(
      'keyFilter(keyFilter(selfOnly(stop(prevent(once(async (_detail?: unknown)'
    )
    expect(code).toContain('"Escape"), "Enter"), ["ctrl"]), []), 200), 300), [])')
    expect(code).toContain('reportAppError(__unhandled) }')
    expect(code).not.toContain('i18n')
    expect(code).toContain('<Part_box onClick={onClick} />')
  })

  it('guards DOM handlers with enabled flags from bindings and literals', async () => {
    /** Generated `guarded` node. */
    const code = nodeBlock(await emitAttachPage(), 'guarded')
    expect(code).toMatch(/const enabled_click = Boolean\(.+\)/)
    expect(code).toContain('async (_detail?: unknown) => { if (!enabled_click) return; try {')
    expect(code).toContain('}, [enabled_click])')
    expect(code).toContain('const enabled_keyup = false')
    expect(code).toContain('if (!enabled_keyup) return;')
  })

  it('attaches gestures through useGestureEvent with modifier options and enabled flags', async () => {
    /** Generated `gestures` node. */
    const code = nodeBlock(await emitAttachPage(), 'gestures')
    expect(code).toContain('const enabled_press = true')
    expect(code).toContain(
      `useGestureEvent(obsRef, 'longpress', onPress, { ms: 500, threshold: 5, direction: "x", enabled: enabled_press })`
    )
    expect(code).toContain('const onPress = useMemo(() => once(async')
    expect(code).not.toContain('if (!enabled_press) return')
    expect(code).toContain(`useGestureEvent(obsRef, 'swipe', onSwipe)`)
    expect(code).toContain(`useGestureEvent(obsRef, 'drag', onDrag)`)
    expect(code).not.toContain('onPress={')
  })

  it('attaches observers with options, sources and hyphenated names; part events stay props', async () => {
    /** Generated `observers` node. */
    const code = nodeBlock(await emitAttachPage(), 'observers')
    expect(code).toContain(
      `useObserverEvent(obsRef, 'visible', onVisible, { threshold: 0.5, rootMargin: "10px", query: "(min-width: 1px)", enabled: enabled_visible })`
    )
    expect(code).toContain('const onReach_end = useCallback(')
    expect(code).toContain(`useObserverEvent(obsRef, 'reach-end', onReach_end)`)
    expect(code).toContain(`useObserverEvent(obsRef, 'resize', onGrow)`)
    expect(code).toContain('onResize={onResize}')
  })

  it('adds template row values to the dependencies of handlers inside a row', async () => {
    /** Generated `row` node rendered per template item. */
    const code = nodeBlock(await emitAttachPage(), 'row')
    expect(code).toContain('}, [item, itemIndex])')
    expect(code).toContain('await run_touch(detail)')
  })
})

describe('event helpers', () => {
  it('maps DOM events to React props and other events to on<Name>', () => {
    expect(handlerProp('dblclick')).toBe('onDoubleClick')
    expect(handlerProp('change.native')).toBe('onChange')
    expect(handlerProp('advance')).toBe('onAdvance')
  })

  it('emits step values for event, item, nested and literal inputs without scope', () => {
    expect(emitStepValue({ $event: true })).toBe('detail')
    expect(emitStepValue({ list: [{ $item: 'id' }, 1], none: undefined })).toBe(
      '{ "list": [(item as any)?.["id"], 1], "none": null }'
    )
    expect(emitStepValue({ $result: 'a' })).toBe('(undefined as any)?.["a"]')
    expect(emitStepValue({ $error: 'message' })).toBe(
      "(undefined instanceof Error ? undefined.message : String(undefined ?? ''))"
    )
    expect(emitStepValue({ $error: true })).toBe('undefined')
  })
})
