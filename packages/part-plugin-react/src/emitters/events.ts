/**
 * Events layer emitter (`framework/react/emitters/events.ts`): Emits DOM/component/custom/observer
 * event chains, browser modifiers, native scheduling, control-flow branches
 * (`when`/`else`/`into`/`then`/`catch`), resource/invalidate/patch/dialog steps, stale-result
 * generation guards, and unmatched-error forwarding to `reportAppError`.
 */
import { chainOf, type IModifier, type IPageNode, type IUnit } from '@migaia/part-host'
import {
  ident,
  RUNTIME_BEHAVIOR_HOOK,
  RUNTIME_BROWSER,
  RUNTIME_CORE,
  RUNTIME_REACT,
  RUNTIME_SHELL,
  spec,
  type ILayerEmitter,
  type INodeEmitState,
  type IPageEmitCtx
} from '../layer-emitter.ts'
import {
  chainNeedsStaleGuard,
  emitStepList,
  emitStepValueWithScope,
  projectHasI18n,
  type IEventsEmitCtx
} from './events-control.ts'
import { bindingExpr } from './bindings.ts'

/** Maps standard lowercase DOM event names to React JSX handler prop names. */
const DOM_EVENT_PROP: Readonly<Record<string, string>> = {
  click: 'onClick',
  dblclick: 'onDoubleClick',
  contextmenu: 'onContextMenu',
  mousedown: 'onMouseDown',
  mouseup: 'onMouseUp',
  mousemove: 'onMouseMove',
  mouseenter: 'onMouseEnter',
  mouseleave: 'onMouseLeave',
  pointerdown: 'onPointerDown',
  pointermove: 'onPointerMove',
  pointerup: 'onPointerUp',
  keydown: 'onKeyDown',
  keyup: 'onKeyUp',
  input: 'onInput',
  change: 'onChange',
  focus: 'onFocus',
  blur: 'onBlur',
  submit: 'onSubmit',
  scroll: 'onScroll',
  wheel: 'onWheel',
  dragstart: 'onDragStart',
  dragover: 'onDragOver',
  dragleave: 'onDragLeave',
  drop: 'onDrop',
  dragend: 'onDragEnd',
  touchstart: 'onTouchStart',
  touchmove: 'onTouchMove',
  touchend: 'onTouchEnd'
}

/** Observer event source names wired through `useObserverEvent`. */
const OBSERVER_EVENTS = new Set([
  'visible',
  'hidden',
  'reach-end',
  'resize',
  'mutate',
  'window-resize',
  'window-scroll',
  'media-query'
])

/** Gesture modifier names attached via `useGestureEvent` instead of a JSX event prop. */
const GESTURE_MODIFIERS = new Set(['outside', 'longpress', 'swipe', 'drag'])

/** Builds the serialized gesture options literal for a gesture modifier and optional `enabled` var. */
function formatGestureOptions(mod: IModifier | undefined, enabledVar: string | undefined): string {
  /** Option object entries for `LongpressController`, `SwipeController`, or `DragController`. */
  const fields: string[] = []
  if (mod?.ms !== undefined) fields.push(`ms: ${mod.ms}`)
  if (mod?.threshold !== undefined) fields.push(`threshold: ${mod.threshold}`)
  if (mod?.direction !== undefined) fields.push(`direction: ${JSON.stringify(mod.direction)}`)
  if (enabledVar !== undefined) fields.push(`enabled: ${enabledVar}`)
  return fields.length > 0 ? `, { ${fields.join(', ')} }` : ''
}

/**
 * Builds the serialized observer options literal merging `chain.options` with optional `enabled`
 * var.
 */
function formatObserverOptions(
  options:
    | { readonly threshold?: number; readonly rootMargin?: string; readonly query?: string }
    | undefined,
  enabledVar: string | undefined
): string {
  /** Option object entries forwarded to `useObserverEvent`. */
  const fields: string[] = []
  if (options?.threshold !== undefined) fields.push(`threshold: ${options.threshold}`)
  if (options?.rootMargin !== undefined)
    fields.push(`rootMargin: ${JSON.stringify(options.rootMargin)}`)
  if (options?.query !== undefined) fields.push(`query: ${JSON.stringify(options.query)}`)
  if (enabledVar !== undefined) fields.push(`enabled: ${enabledVar}`)
  return fields.length > 0 ? `, { ${fields.join(', ')} }` : ''
}

/** Component/DOM prop name of an event: `dblclick` -> `onDoubleClick`, `advance` -> `onAdvance`. */
export function handlerProp(event: string): string {
  const clean = event.endsWith('.native') ? event.slice(0, -7) : event
  if (clean in DOM_EVENT_PROP) return DOM_EVENT_PROP[clean]
  return `on${clean[0].toUpperCase()}${clean.slice(1)}`
}

/**
 * Emits a value expression inside an event step (supports `$event`, `$item`, nested objects, or
 * literals).
 */
export function emitStepValue(value: unknown): string {
  return emitStepValueWithScope(value, {})
}

/**
 * Layer emitter for `node.on` event chains, browser modifiers, schedules, control flow, and
 * observer hooks.
 */
export const eventsLayerEmitter: ILayerEmitter = {
  name: 'events',
  emit(ctx: IPageEmitCtx, state: INodeEmitState, node: IPageNode, part: IUnit): void {
    /** Events the part declares; they are component event props, never observer sources. */
    const partEvents = new Set<string>(part.config.kind === 'part' ? part.config.events : [])
    const browserRuntime = spec(ctx.file, RUNTIME_BROWSER)
    const coreRuntime = spec(ctx.file, RUNTIME_CORE)
    const reactRuntime = spec(ctx.file, RUNTIME_REACT)
    const shellRuntime = spec(ctx.file, RUNTIME_SHELL)
    const wiringSpec = spec(ctx.file, ctx.wiringFile)
    const hasI18n = projectHasI18n(ctx.project)
    /** Per-node counter generating distinct local variable names across events. */
    const counter = { n: 0 }

    for (const [event, wiring] of Object.entries(node.on ?? {})) {
      const chain = chainOf(wiring)
      if (ctx.layerEmitters.some((layer) => layer.handlesEventChain?.(chain) === true)) continue
      const handlerDeps = new Set<string>(state.inTemplate ? ['item', 'itemIndex'] : [])
      /** Optional local boolean variable controlling whether this event/observer/gesture is active. */
      let enabledVar: string | undefined
      if (chain.enabled !== undefined) {
        const enabledExpr =
          typeof chain.enabled === 'boolean'
            ? String(chain.enabled)
            : `Boolean(${bindingExpr(ctx, state, chain.enabled)})`
        enabledVar = `enabled_${ident(event)}`
        state.lines.push(`  const ${enabledVar} = ${enabledExpr}`)
      }
      const needsStale = chainNeedsStaleGuard(chain)
      /** Per-event generation counter ref dropping superseded or post-unmount completions. */
      let genRefName: string | undefined
      if (needsStale) {
        state.needsMountedRef = true
        ctx.imports.add('react', 'useRef')
        genRefName = `genRef_${ident(event)}`
        state.lines.push(`  const ${genRefName} = useRef(0)`)
      }

      const ectx: IEventsEmitCtx = {
        ctx,
        state,
        handlerDeps,
        coreRuntime,
        browserRuntime,
        shellRuntime,
        wiringSpec,
        genRefName,
        hasI18n,
        counter
      }
      const stepStmts = emitStepList(ectx, chain.steps, {})
      ctx.imports.add(shellRuntime, 'reportAppError')
      let reportCall = 'reportAppError(__unhandled)'
      if (hasI18n) {
        ctx.imports.add(wiringSpec, 'i18n')
        reportCall = 'reportAppError(__unhandled, i18n)'
      }

      /** Attachment-level gesture modifier (`outside`, `longpress`, `swipe`, `drag`), if present. */
      let gestureMod: IModifier | undefined
      /** Count of wrapper modifiers applied around `handler`. */
      let wrappedCount = 0
      const wrapperMods: IModifier[] = []
      for (const m of chain.modifiers ?? []) {
        if (GESTURE_MODIFIERS.has(m.use)) {
          gestureMod = m
          continue
        }
        wrappedCount += 1
        wrapperMods.push(m)
      }
      /** Effective gesture attachment kind (from modifier or event name fallback). */
      const gestureKind = gestureMod?.use ?? (GESTURE_MODIFIERS.has(event) ? event : undefined)
      // An event the part declares itself (a scale region's `resize`) is a component event prop,
      // even when its name matches an observer source.
      const isObserver =
        gestureKind === undefined &&
        (chain.source !== undefined || (OBSERVER_EVENTS.has(event) && !partEvents.has(event)))
      const enabledGuard =
        enabledVar !== undefined && gestureKind === undefined && !isObserver
          ? `if (!${enabledVar}) return; `
          : ''
      if (enabledGuard.length > 0 && enabledVar !== undefined) handlerDeps.add(enabledVar)

      const preamble = genRefName !== undefined ? `const __gen = ++${genRefName}.current; ` : ''
      const catchGuard =
        genRefName !== undefined
          ? `if (!mountedRef.current || ${genRefName}.current !== __gen) return; `
          : ''
      const stepBody = stepStmts.join('; ')
      const detailParam = /\bdetail\b/.test(stepBody) ? 'detail?: unknown' : '_detail?: unknown'
      let handler = `async (${detailParam}) => { ${enabledGuard}${preamble}try { ${stepBody} } catch (__unhandled) { ${catchGuard}${reportCall} } }`

      for (const m of wrapperMods) {
        const fnName =
          m.use === 'self'
            ? 'selfOnly'
            : m.use === 'key'
              ? 'keyFilter'
              : m.use === 'exact'
                ? 'exactFilter'
                : m.use
        ctx.imports.add(browserRuntime, fnName)
        if (m.use === 'once' || m.use === 'prevent' || m.use === 'stop' || m.use === 'self')
          handler = `${fnName}(${handler})`
        else if (m.use === 'key')
          handler = `${fnName}(${handler}, ${JSON.stringify(m.key ?? 'Enter')})`
        else if (m.use === 'exact')
          handler = `${fnName}(${handler}, ${JSON.stringify(m.modifiers ?? [])})`
        else handler = `${fnName}(${handler}, ${m.ms ?? 300})`
      }

      const deps = `[${[...handlerDeps].join(', ')}]`
      const propName = handlerProp(event)
      /**
       * Valid JS identifier for the local memoized handler variable (handles hyphenated observer
       * names).
       */
      const handlerVar = ident(propName)
      const hook = wrappedCount > 0 ? 'useMemo' : 'useCallback'
      ctx.imports.add('react', hook)
      state.lines.push(
        hook === 'useMemo'
          ? `  const ${handlerVar} = useMemo(() => ${handler}, ${deps})`
          : `  const ${handlerVar} = useCallback(${handler}, ${deps})`
      )
      if (gestureKind !== undefined) {
        state.needsObserverRef = true
        ctx.imports.add(spec(ctx.file, RUNTIME_BEHAVIOR_HOOK), 'useGestureEvent')
        const gestureOpts = formatGestureOptions(gestureMod, enabledVar)
        state.lines.push(`  useGestureEvent(obsRef, '${gestureKind}', ${handlerVar}${gestureOpts})`)
      } else if (isObserver) {
        state.needsObserverRef = true
        ctx.imports.add(reactRuntime, 'useObserverEvent')
        const source = chain.source ?? event
        const opts = formatObserverOptions(chain.options, enabledVar)
        state.lines.push(`  useObserverEvent(obsRef, '${source}', ${handlerVar}${opts})`)
      } else {
        state.props.push(`${propName}={${handlerVar}}`)
      }
    }
  }
}
