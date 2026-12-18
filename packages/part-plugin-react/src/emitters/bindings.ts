/**
 * Reactive bindings layer emitter (`framework/react/emitters/bindings.ts`): Resolves `store`,
 * `derive` (with optional params), `context` (default or plugin `emit`), `resource` (built-in or
 * plugin `emit`), `hook`, `$t`, and `$item` using hoisted selectors.
 */
import { createHostError, HostErrorCode, isStreamOp } from '@migaia/part-host'
import { isBinding, isItemRef, type IBinding, type IPageNode } from '@migaia/part-host'
import { hostErrorText } from '@migaia/part-host'
import {
  canonicalStoreId,
  ensureStoreVar,
  ident,
  isExternalSourceStore,
  noteDerivePageStores,
  requireUnit,
  resourceEmitterOf,
  RUNTIME_BROWSER,
  RUNTIME_CORE,
  RUNTIME_REACT,
  spec,
  storeEmitterOf,
  type ILayerEmitter,
  type INodeEmitState,
  type IPageEmitCtx
} from '../layer-emitter.ts'
import { resolveContextEmitter } from './context.ts'
import { ensureFieldVar, ensureFormStateVar } from './form-scope-emit.ts'

/**
 * Parses a resource binding (`{ resource: 'res.op[.path]', select? }`) into resource, op, and
 * optional field path.
 */
export function parseResourceBinding(binding: {
  readonly resource: string
  readonly select?: string
}): {
  readonly res: string
  readonly op: string
  readonly fieldPath?: string
} {
  /** Dot-split parts of `binding.resource`. */
  const parts = binding.resource.split('.')
  const res = parts[0]
  const op = parts[1] ?? ''
  /** Sub-path extracted from `binding.resource` beyond `res.op`. */
  const inlinePath = parts.slice(2).join('.')
  /** Combined field path including optional `binding.select`. */
  const fieldPath =
    inlinePath && binding.select
      ? `${inlinePath}.${binding.select}`
      : inlinePath || binding.select || undefined
  return { res, op, fieldPath }
}

/**
 * Emits the params argument of a derive hook call. Literal-only params hoist to one module
 * constant. When a param is a binding, each bound value is read in the component body and the
 * params object is memoized on those values, so the derive recomputes only when a bound value
 * changes.
 */
function deriveParamsExpr(
  ctx: IPageEmitCtx,
  state: INodeEmitState,
  params: Readonly<Record<string, unknown>>
): string {
  /** Position of this params object among the node's hoisted and body lines; keeps names unique. */
  const slot = `${state.name}_${state.hoisted.length}_${state.lines.length}`
  /** Object-literal fields of the params argument, in declaration order. */
  const fields: string[] = []
  /** Body variables holding bound param values; also the memo dependencies. */
  const deps: string[] = []
  for (const [key, value] of Object.entries(params)) {
    if (!isBinding(value)) {
      fields.push(`${JSON.stringify(key)}: ${JSON.stringify(value)}`)
      continue
    }
    const varName = `deriveParam_${slot}_${deps.length}`
    state.lines.push(`  const ${varName} = ${bindingExpr(ctx, state, value)}`)
    fields.push(`${JSON.stringify(key)}: ${varName}`)
    deps.push(varName)
  }
  if (deps.length === 0) {
    const paramConst = `DERIVE_PARAMS_${slot}`
    state.hoisted.push(`const ${paramConst} = ${JSON.stringify(params)} as const`)
    return paramConst
  }
  ctx.imports.add('react', 'useMemo')
  const memoVar = `deriveParams_${slot}`
  state.lines.push(
    `  const ${memoVar} = useMemo(() => ({ ${fields.join(', ')} }), [${deps.join(', ')}])`
  )
  return memoVar
}

/** Emits a reactive expression reading one binding using hoisted selectors and pluggable emitters. */
export function bindingExpr(ctx: IPageEmitCtx, state: INodeEmitState, binding: IBinding): string {
  const reactRuntime = spec(ctx.file, RUNTIME_REACT)
  const wiringSpec = spec(ctx.file, ctx.wiringFile)

  if ('$field' in binding) {
    /** Field handle variable of the nearest form scope. */
    const fieldVar = ensureFieldVar(ctx, state, binding.$field)
    return binding.select === undefined
      ? `(${fieldVar}.value as any)`
      : `${fieldVar}.${binding.select}`
  }
  if ('$form' in binding) return `${ensureFormStateVar(ctx, state)}.${binding.$form}`
  if ('$item' in binding)
    return binding.$item === true ? 'item' : `(item as any)?.[${JSON.stringify(binding.$item)}]`
  if ('$route' in binding) return 'undefined'
  if ('$env' in binding) {
    ctx.imports.add(spec(ctx.file, RUNTIME_BROWSER), 'useEnv')
    return `useEnv(${JSON.stringify(binding.$env)})`
  }
  if ('rules' in binding) {
    /** Constant holding the values, emitted once in the wiring module. */
    const name = `rules_${ident(binding.rules)}`
    ctx.imports.add(wiringSpec, name)
    /** Path below the constant; the graph check already refused an unknown one. */
    const path = binding.select === undefined ? [] : binding.select.split('.')
    return `${name}${path.map((key) => `[${JSON.stringify(key)}]`).join('')}`
  }
  if ('$asset' in binding) {
    const hash = binding.$asset
    return ctx.dev
      ? JSON.stringify(`/__part/assets/${hash}`)
      : `((globalThis as { __PART_ASSET_BASE__?: string }).__PART_ASSET_BASE__ ?? '/assets') + ${JSON.stringify(`/${hash}`)}`
  }
  if ('$t' in binding) {
    state.needT = true
    const args = binding.args ? `, ${JSON.stringify(binding.args)}` : ''
    return `t(${JSON.stringify(binding.$t)}${args})`
  }
  if ('hook' in binding)
    return binding.field
      ? `hook_${ident(binding.hook)}?.${binding.field}`
      : `hook_${ident(binding.hook)}`
  if ('derive' in binding) {
    noteDerivePageStores(ctx, binding.derive)
    const did = ident(binding.derive)
    ctx.imports.add(wiringSpec, `useDerive_${did}`)
    /** Hook call reading the derive, with its params argument when declared. */
    const callExpr =
      binding.params === undefined
        ? `useDerive_${did}()`
        : `useDerive_${did}(${deriveParamsExpr(ctx, state, binding.params)})`
    return binding.select ? `(${callExpr} as any)?.[${JSON.stringify(binding.select)}]` : callExpr
  }
  if ('resource' in binding) {
    const { res, op, fieldPath } = parseResourceBinding(binding)
    const resUnit = requireUnit(ctx.project, 'resource', res)
    const pluginEmitter = resourceEmitterOf(ctx.project, res)
    if (
      pluginEmitter !== undefined &&
      resUnit.config.kind === 'resource' &&
      !isStreamOp(resUnit.config, op)
    ) {
      return pluginEmitter.emitRead({
        project: ctx.project,
        unit: resUnit,
        config: resUnit.config,
        resourceId: res,
        op,
        fieldPath,
        file: ctx.file,
        wiringFile: ctx.wiringFile,
        imports: ctx.imports,
        selectors: ctx.selectors
      })
    }
    ctx.imports.add(wiringSpec, `read_${ident(res)}_${ident(op)}`)
    if (fieldPath === undefined) {
      ctx.imports.add(reactRuntime, 'useResource')
      return `useResource(read_${ident(res)}_${ident(op)})`
    }
    ctx.imports.add(reactRuntime, 'useResourceSelect')
    ctx.imports.add(spec(ctx.file, RUNTIME_CORE), 'type ISnapshot')
    const selName = ctx.selectors.resourceField(fieldPath)
    return `useResourceSelect(read_${ident(res)}_${ident(op)}, ${selName})`
  }
  if ('context' in binding) {
    const ctxUnit = requireUnit(ctx.project, 'context', binding.context)
    if (ctxUnit.config.kind !== 'context' || !(binding.field in ctxUnit.config.fields)) {
      throw createHostError(
        HostErrorCode.CONTEXT_FIELD_NOT_FOUND,
        hostErrorText.contextFieldNotFound(binding.context, binding.field)
      )
    }
    const emitter = resolveContextEmitter(ctx.project, binding.context)
    return emitter.emitRead({
      ctx,
      state,
      unit: ctxUnit,
      config: ctxUnit.config,
      cid: ident(ctxUnit.id),
      field: binding.field
    })
  }

  const storeId = canonicalStoreId(ctx.project, binding.store)
  const selectPath = binding.select
  const storeVar = ensureStoreVar(ctx, state, storeId)
  const stateType = `IState_${ident(storeId)}`
  ctx.imports.add(wiringSpec, `type ${stateType}`)
  const fieldSel = ctx.selectors.storeField(storeId, selectPath, stateType)
  /**
   * Selector actually subscribed: the hoisted field selector, or an O(1) keyed entry read when
   * `key` is set.
   */
  const selName =
    binding.key === undefined
      ? fieldSel
      : `(s: ${stateType}) => (${fieldSel}(s) as any)?.[String(${isItemRef(binding.key) ? bindingExpr(ctx, state, binding.key) : JSON.stringify(binding.key)})]`
  const pluginStoreEmitter = storeEmitterOf(ctx.project, storeId)
  if (pluginStoreEmitter !== undefined) {
    return pluginStoreEmitter.emitSelect({
      file: ctx.file,
      imports: ctx.imports,
      storeExpr: storeVar,
      selectorExpr: selName
    })
  }
  const selectHook = isExternalSourceStore(ctx.project, storeId) ? 'useExternalSelect' : 'useSelect'
  ctx.imports.add(reactRuntime, selectHook)
  return `${selectHook}(${storeVar}, ${selName})`
}

/**
 * Body local holding bound prop `prop`. The `bind_` prefix keeps it apart from the locals the
 * generator adds itself (`t`, `previewState`, `attrs` and others), which a prop may share a name
 * with.
 */
function boundLocal(prop: string): string {
  return `bind_${ident(prop)}`
}

/** Layer emitter for `node.bind` subscriptions and dev-only `devRecord` instrumentation. */
export const bindingsLayerEmitter: ILayerEmitter = {
  name: 'bindings',
  emit(ctx: IPageEmitCtx, state: INodeEmitState, node: IPageNode): void {
    for (const [prop, binding] of Object.entries(node.bind ?? {})) {
      if ('$route' in binding) continue
      state.lines.push(`  const ${boundLocal(prop)} = ${bindingExpr(ctx, state, binding)}`)
      state.props.push(`${prop}={${boundLocal(prop)}}`)
    }
  },
  afterHooks(ctx: IPageEmitCtx, state: INodeEmitState, node: IPageNode): void {
    const boundKeys = Object.keys(node.bind ?? {})
    if (ctx.dev && boundKeys.length > 0 && !state.inTemplate) {
      ctx.imports.add(spec(ctx.file, RUNTIME_CORE), 'devRecord')
      const recFields = boundKeys.map((k) => `${JSON.stringify(k)}: ${boundLocal(k)}`).join(', ')
      state.lines.push(`  devRecord('${node.id}', { ${recFields} })`)
    }
  }
}
