/**
 * Emits per-page React TSX modules (`pages/<id>.tsx`) for `@migaia/part-plugin-react/codegen`.
 *
 * Supports:
 *
 * - Reactive bindings: `store`, `derive`, `context` (`react` & `tanstack`), `resource` (`builtin` |
 *   `tanstack` | `ahooks`), parallel `queries`, `stream`, `hook`, `$t`, `$item`, `$route`,
 *   `$error`, `$valid`.
 * - Dynamic layout props (`direction`, `columns`, `gap`, `side`, `layoutMode`).
 * - Dynamic component switching (`dynamicPart`) with collision-safe imports.
 * - Dynamic forms (`node.form` + `FormProvider` + `FormRuntime` submit validation gating).
 * - Conditional rendering (`when` with `$not`/`$and`/`$or`/`$eq`/`$ne`).
 * - Local custom parts (`role: 'cell'`, `hooks`, `hocs`) and multi-library external materials.
 */
import {
  codegenUnitKey,
  isCodegenBinding,
  isCodegenI18nRef,
  isCodegenItemRef,
  normalizeEventChain,
  type ICodegenBinding,
  type ICodegenCondition,
  type ICodegenDynamicPart,
  type ICodegenEventChain,
  type ICodegenNodeForm,
  type ICodegenPage,
  type ICodegenPageNode,
  type ICodegenProject,
  type IColumn,
  type IColumnTemplateNode,
  type IPartCodegenConfig
} from '@migaia/part-host/codegen'
import {
  fileHeader,
  handlerProp,
  ident,
  ImportCollector,
  isEventRef,
  OBSERVER_EVENTS,
  PLACEMENT_KEYS,
  relativeSpec,
  requireUnit,
  resolveContextEngine,
  resolveResourceEngine,
  unitImportSpec
} from './shared.ts'

/** Shared context passed through page emission helpers. */
type IEmitPageCtx = {
  readonly project: ICodegenProject
  readonly page: ICodegenPage
  readonly file: string
  readonly wiringFile: string
  readonly routerFile: string
  readonly runtimeCore: string
  readonly runtimeReact: string
  readonly dev: boolean
  readonly imports: ImportCollector
  readonly out: string[]
  readonly pageStores: Set<string>
}

/** Per-node hoisted hook requirements kept above conditional early returns. */
type INodeHoistFlags = {
  needT: boolean
  needRouteParams: boolean
  needRouteCtx: boolean
  /** Own form variable when the current node itself declares `node.form`. */
  localFormVar?: string
  /** Own form id when the current node itself declares `node.form`. */
  localFormId?: string
  /** Map from form scope key (`''` for nearest enclosing, or explicit id) -> local variable name. */
  readonly activeForms: Map<string, string>
  /** Extra unconditional hook lines emitted at top of node component. */
  readonly extraLines: string[]
  /** Counter for unique helper locals. */
  extraSeq: number
}

/** Records page-scoped stores so `Page_<id>` resets them before first render. */
function notePageStore(ctx: IEmitPageCtx, storeId: string): void {
  /** Store unit configuration. */
  const cfg = ctx.project.units.get(codegenUnitKey('store', storeId))?.config
  if (cfg?.kind === 'store' && cfg.scope === 'page') ctx.pageStores.add(storeId)
}

/** Registers an `activeForm` lookup in `flags` and returns its hoisted variable identifier. */
function ensureActiveFormVar(
  ctx: IEmitPageCtx,
  formId: string | undefined,
  flags: INodeHoistFlags
): string {
  if (flags.localFormVar !== undefined && (formId === undefined || formId === flags.localFormId)) {
    return flags.localFormVar
  }
  /** Map key (`''` for default enclosing form). */
  const key = formId ?? ''
  /** Already-registered variable name. */
  const existing = flags.activeForms.get(key)
  if (existing !== undefined) return existing
  /** New local variable identifier. */
  const varName = formId ? `activeForm_${ident(formId)}` : 'activeForm_default'
  ctx.imports.add(ctx.runtimeReact, 'useActiveForm')
  flags.activeForms.set(key, varName)
  return varName
}

/** Emits a React expression for one reactive binding, hoisting any top-level hooks into `flags`. */
function emitBindingExpr(
  ctx: IEmitPageCtx,
  binding: ICodegenBinding,
  flags: INodeHoistFlags
): string {
  if ('$item' in binding) {
    return binding.$item === true
      ? 'item'
      : `(item as Record<string, unknown>)?.[${JSON.stringify(binding.$item)}]`
  }
  if ('$t' in binding) {
    flags.needT = true
    /** Optional interpolation args literal. */
    const args = binding.args ? `, ${JSON.stringify(binding.args)}` : ''
    return `t(${JSON.stringify(binding.$t)}${args})`
  }
  if ('$route' in binding) {
    flags.needRouteParams = true
    return `routeParams[${JSON.stringify(binding.$route)}]`
  }
  if ('$error' in binding) {
    ctx.imports.add(ctx.runtimeReact, 'useFormError')
    if (binding.form && ctx.project.units.has(codegenUnitKey('form', binding.form))) {
      ctx.imports.add(relativeSpec(ctx.file, ctx.wiringFile), `form_${ident(binding.form)}`)
      return `useFormError(form_${ident(binding.form)}, ${JSON.stringify(binding.$error)})`
    }
    /** Enclosing active form variable. */
    const formVar = ensureActiveFormVar(ctx, binding.form, flags)
    return `useFormError(${formVar}, ${JSON.stringify(binding.$error)})`
  }
  if ('$valid' in binding) {
    ctx.imports.add(ctx.runtimeReact, 'useFormValid')
    if (binding.form && ctx.project.units.has(codegenUnitKey('form', binding.form))) {
      ctx.imports.add(relativeSpec(ctx.file, ctx.wiringFile), `form_${ident(binding.form)}`)
      return `useFormValid(form_${ident(binding.form)})`
    }
    /** Enclosing active form variable. */
    const formVar = ensureActiveFormVar(ctx, binding.form, flags)
    return `useFormValid(${formVar})`
  }
  if ('hook' in binding) {
    return binding.field
      ? `(hook_${ident(binding.hook)} as Record<string, unknown>)?.[${JSON.stringify(binding.field)}]`
      : `hook_${ident(binding.hook)}`
  }
  if ('derive' in binding) {
    ctx.imports.add(relativeSpec(ctx.file, ctx.wiringFile), `useDerive_${ident(binding.derive)}`)
    return binding.select
      ? `(useDerive_${ident(binding.derive)}() as Record<string, unknown>)?.[${JSON.stringify(binding.select)}]`
      : `useDerive_${ident(binding.derive)}()`
  }
  if ('queries' in binding) {
    const [res, group] = binding.queries.split('.')
    /** Referenced resource unit. */
    const resUnit = requireUnit(ctx.project, 'resource', res)
    /** Resolved engine for this resource. */
    const resEngine =
      resUnit.config.kind === 'resource'
        ? resolveResourceEngine(ctx.project, resUnit.config)
        : 'builtin'
    if (resEngine === 'tanstack' || resEngine === 'ahooks') {
      ctx.imports.add(
        relativeSpec(ctx.file, ctx.wiringFile),
        `useQueries_${ident(res)}_${ident(group)}`
      )
      return `useQueries_${ident(res)}_${ident(group)}()`
    }
    ctx.imports.add(ctx.runtimeReact, 'useResources')
    ctx.imports.add(relativeSpec(ctx.file, ctx.wiringFile), `queries_${ident(res)}_${ident(group)}`)
    return `useResources(queries_${ident(res)}_${ident(group)})`
  }
  if ('resource' in binding) {
    const [res, op] = binding.resource.split('.')
    /** Referenced resource unit. */
    const resUnit = requireUnit(ctx.project, 'resource', res)
    /** Resolved engine for this resource. */
    const resEngine =
      resUnit.config.kind === 'resource'
        ? resolveResourceEngine(ctx.project, resUnit.config)
        : 'builtin'
    if (resEngine === 'tanstack' || resEngine === 'ahooks') {
      /** True when `op` is declared in `reads`. */
      const isRead = resUnit.config.kind === 'resource' && (resUnit.config.reads ?? []).includes(op)
      /** Hook symbol exported by `wiring.ts`. */
      const hookSym = isRead
        ? `useRead_${ident(res)}_${ident(op)}`
        : `useMutation_${ident(res)}_${ident(op)}`
      ctx.imports.add(relativeSpec(ctx.file, ctx.wiringFile), hookSym)
      return `${hookSym}()`
    }
    ctx.imports.add(ctx.runtimeReact, 'useResource')
    ctx.imports.add(relativeSpec(ctx.file, ctx.wiringFile), `read_${ident(res)}_${ident(op)}`)
    return `useResource(read_${ident(res)}_${ident(op)})`
  }
  if ('stream' in binding) {
    const [res, op] = binding.stream.split('.')
    ctx.imports.add(ctx.runtimeReact, 'useSubscription')
    ctx.imports.add(relativeSpec(ctx.file, ctx.wiringFile), `stream_${ident(res)}_${ident(op)}`)
    return `useSubscription(stream_${ident(res)}_${ident(op)})`
  }

  if ('store' in binding) {
    notePageStore(ctx, binding.store)
    ctx.imports.add(ctx.runtimeReact, 'useSelect')
    ctx.imports.add(relativeSpec(ctx.file, ctx.wiringFile), `store_${ident(binding.store)}`)
    return `useSelect(store_${ident(binding.store)}, (s) => (s as Record<string, unknown>)[${JSON.stringify(binding.select)}])`
  }

  /** Referenced context unit config. */
  const ctxCfg = requireUnit(ctx.project, 'context', binding.context).config
  if (ctxCfg.kind !== 'context' || !(binding.field in ctxCfg.fields)) {
    throw new Error(`context "${binding.context}" has no field "${binding.field}"`)
  }
  /** Backing store id and field for this context entry. */
  const storeId = ctxCfg.fields[binding.field].store
  const selectField = ctxCfg.fields[binding.field].select
  notePageStore(ctx, storeId)
  ctx.imports.add(ctx.runtimeReact, 'useSelect')
  ctx.imports.add(relativeSpec(ctx.file, ctx.wiringFile), `store_${ident(storeId)}`)

  /** Active context engine (`'react'` or `'tanstack'`). */
  const contextEngine = resolveContextEngine(ctx.project)
  if (contextEngine === 'tanstack') {
    flags.needRouteCtx = true
    /** Unconditional store fallback variable keeping React Hook order valid. */
    const fbVar = `ctxFb_${flags.extraSeq++}`
    flags.extraLines.push(
      `  const ${fbVar} = useSelect(store_${ident(storeId)}, (s) => (s as Record<string, unknown>)[${JSON.stringify(selectField)}])`
    )
    return `(routeCtx[${JSON.stringify(binding.field)}] !== undefined ? routeCtx[${JSON.stringify(binding.field)}] : ${fbVar})`
  }
  if (ctxCfg.dynamic) {
    ctx.imports.add('react', 'useContext')
    ctx.imports.add(relativeSpec(ctx.file, ctx.wiringFile), `Context_${ident(binding.context)}`)
    /** Unconditional dynamic React Context read. */
    const dynVar = `ctxDyn_${flags.extraSeq++}`
    /** Unconditional store fallback variable. */
    const fbVar = `ctxFb_${flags.extraSeq++}`
    flags.extraLines.push(`  const ${dynVar} = useContext(Context_${ident(binding.context)})`)
    flags.extraLines.push(
      `  const ${fbVar} = useSelect(store_${ident(storeId)}, (s) => (s as Record<string, unknown>)[${JSON.stringify(selectField)}])`
    )
    return `(${dynVar}[${JSON.stringify(binding.field)}] !== undefined ? ${dynVar}[${JSON.stringify(binding.field)}] : ${fbVar})`
  }
  return `useSelect(store_${ident(storeId)}, (s) => (s as Record<string, unknown>)[${JSON.stringify(selectField)}])`
}

/** Emits one operand of `$eq`/`$ne` inside `when`. */
function emitConditionSide(
  ctx: IEmitPageCtx,
  side: unknown,
  counter: { n: number },
  lines: string[],
  flags: INodeHoistFlags
): string {
  if (isCodegenItemRef(side)) {
    return side.$item === true
      ? 'item'
      : `(item as Record<string, unknown>)?.[${JSON.stringify(side.$item)}]`
  }
  if (isCodegenBinding(side)) {
    /** Local hook variable name. */
    const v = `cond_${counter.n++}`
    lines.push(`  const ${v} = ${emitBindingExpr(ctx, side, flags)}`)
    return v
  }
  return JSON.stringify(side)
}

/** Negates an emitted `when` condition expression without double negation or redundant casts. */
function negateConditionExpr(expr: string): string {
  if (expr.startsWith('!(') && expr.endsWith(')')) {
    return expr.slice(2, -1)
  }
  if (expr.startsWith('!') && /^[a-zA-Z0-9_$]+$/.test(expr.slice(1))) {
    return expr.slice(1)
  }
  if (/^[a-zA-Z0-9_$]+$/.test(expr)) {
    return `!${expr}`
  }
  return `!(${expr})`
}

/** Emits a boolean expression for `when`, lifting reactive bindings to hook calls above the branch. */
function emitConditionExpr(
  ctx: IEmitPageCtx,
  cond: ICodegenCondition,
  counter: { n: number },
  lines: string[],
  flags: INodeHoistFlags
): string {
  if (isCodegenItemRef(cond)) {
    return cond.$item === true
      ? 'item'
      : `(item as Record<string, unknown>)?.[${JSON.stringify(cond.$item)}]`
  }
  if (isCodegenBinding(cond)) {
    /** Local hook variable name. */
    const v = `cond_${counter.n++}`
    lines.push(`  const ${v} = ${emitBindingExpr(ctx, cond, flags)}`)
    return v
  }
  if ('$not' in cond)
    return negateConditionExpr(emitConditionExpr(ctx, cond.$not, counter, lines, flags))
  if ('$and' in cond) {
    return `(${cond.$and.map((c) => emitConditionExpr(ctx, c, counter, lines, flags)).join(' && ')})`
  }
  if ('$or' in cond) {
    return `(${cond.$or.map((c) => emitConditionExpr(ctx, c, counter, lines, flags)).join(' || ')})`
  }
  /** Equality operator. */
  const op = '$eq' in cond ? '===' : '!=='
  /** Comparison pair. */
  const [left, right] = '$eq' in cond ? cond.$eq : cond.$ne
  /** Left operand expression. */
  const leftExpr = emitConditionSide(ctx, left, counter, lines, flags)
  /** Right operand expression. */
  const rightExpr = emitConditionSide(ctx, right, counter, lines, flags)
  return `(${leftExpr} ${op} ${rightExpr})`
}

/** Emits a value expression inside an event step (`$event`, `$item`, nested object/array, literal). */
function emitStepValue(value: unknown): string {
  if (isEventRef(value)) {
    return value.$event === true
      ? 'detail'
      : `(detail as Record<string, unknown>)?.[${JSON.stringify(value.$event)}]`
  }
  if (isCodegenItemRef(value)) {
    return value.$item === true
      ? 'item'
      : `(item as Record<string, unknown>)?.[${JSON.stringify(value.$item)}]`
  }
  if (Array.isArray(value)) return `[${value.map(emitStepValue).join(', ')}]`
  if (value !== null && typeof value === 'object') {
    /** Serialized object entries. */
    const entries = Object.entries(value).map(
      ([k, v]) => `${JSON.stringify(k)}: ${emitStepValue(v)}`
    )
    return `{ ${entries.join(', ')} }`
  }
  return JSON.stringify(value ?? null)
}

/** Emits inline JSX for one node inside a DataTable column template subtree. */
function emitColumnTemplateJsx(ctx: IEmitPageCtx, tpl: IColumnTemplateNode): string {
  /** Referenced part unit. */
  const part = requireUnit(ctx.project, 'part', tpl.part)
  if (part.config.kind !== 'part') return 'null'
  /** Collision-safe local component identifier. */
  const compName = ctx.imports.addUnique(
    unitImportSpec(ctx.file, part),
    part.config.component,
    part.id
  )
  /** JSX prop strings. */
  const props: string[] = []
  for (const [k, v] of Object.entries(tpl.props ?? {})) {
    if (isCodegenItemRef(v)) {
      /** Row field lookup. */
      const expr = v.$item === true ? 'item' : `item[${JSON.stringify(v.$item)}]`
      props.push(`${k}={${expr} as never}`)
    } else {
      props.push(`${k}={${JSON.stringify(v)}}`)
    }
  }
  if (tpl.style && Object.keys(tpl.style).length > 0)
    props.push(`style={${JSON.stringify(tpl.style)}}`)
  /** Rendered children JSX. */
  const children = (tpl.children ?? []).map((c) => emitColumnTemplateJsx(ctx, c)).join('')
  /** Formatted attribute string. */
  const attrs = props.length > 0 ? ` ${props.join(' ')}` : ''
  return children === ''
    ? `<${compName}${attrs} />`
    : `<${compName}${attrs}>${children}</${compName}>`
}

/** Resolved component target info for static or `dynamicPart` nodes. */
type IResolvedNodeTarget = {
  /** JSX tag identifier rendered by this node (`Comp` or `DynamicComp`). */
  readonly tag: string
  /** True when the container uses free-layout placement for its children. */
  readonly free: boolean
  /** Part-level `forwardRef` flag. */
  readonly partForwardRef: boolean
  /** True when the part itself accepts an `onSubmit` prop (`'submit'` in `events`). */
  readonly partHasSubmitEvent: boolean
  /** Part-level HOC ids. */
  readonly partHocs: readonly string[]
  /** Part-level CSS custom property style hooks. */
  readonly styleHooks: Readonly<Record<string, string>>
  /** Declared part prop names (used for optional `form` prop forwarding). */
  readonly declaredProps: Readonly<Record<string, unknown>>
}

/** Resolves static or `dynamicPart` imports and emits `DYNAMIC_PARTS_<name>` table when dynamic. */
function resolveNodeTarget(
  ctx: IEmitPageCtx,
  node: ICodegenPageNode,
  name: string,
  hoisted: string[],
  lines: string[],
  flags: INodeHoistFlags
): IResolvedNodeTarget | undefined {
  if (node.dynamicPart !== undefined) {
    /** Dynamic part switching declaration. */
    const dyn: ICodegenDynamicPart = node.dynamicPart
    ctx.imports.add('react', 'type ComponentType')
    /** Map entries linking dynamic keys to imported React components. */
    const mapEntries: string[] = []
    /** True only when EVERY mapped target and fallback part uses `layout: 'free'`. */
    let allFree = true
    for (const [key, partId] of Object.entries(dyn.map)) {
      /** Mapped part unit. */
      const target = requireUnit(ctx.project, 'part', partId)
      if (target.config.kind !== 'part') continue
      if (target.config.layout !== 'free') allFree = false
      /** Collision-safe imported component identifier. */
      const local = ctx.imports.addUnique(
        unitImportSpec(ctx.file, target),
        target.config.component,
        target.id
      )
      mapEntries.push(`${JSON.stringify(key)}: ${local}`)
    }
    /** Fallback part unit. */
    const fbUnit = requireUnit(ctx.project, 'part', dyn.fallback)
    if (fbUnit.config.kind !== 'part') return undefined
    if (fbUnit.config.layout !== 'free') allFree = false
    /** Collision-safe fallback component identifier. */
    const fbLocal = ctx.imports.addUnique(
      unitImportSpec(ctx.file, fbUnit),
      fbUnit.config.component,
      fbUnit.id
    )
    hoisted.push(`const DYNAMIC_PARTS_${name} = { ${mapEntries.join(', ')} } as const`)
    lines.push(`  const dynamicKey = ${emitBindingExpr(ctx, dyn.source, flags)}`)
    lines.push(
      `  const DynamicComp = (DYNAMIC_PARTS_${name}[String(dynamicKey) as keyof typeof DYNAMIC_PARTS_${name}] ?? ${fbLocal}) as ComponentType<Record<string, unknown>>`
    )
    return {
      tag: 'DynamicComp',
      free: allFree,
      partForwardRef: fbUnit.config.forwardRef === true,
      partHasSubmitEvent: fbUnit.config.events.includes('submit'),
      partHocs: fbUnit.config.hocs ?? [],
      styleHooks: fbUnit.config.styleHooks ?? {},
      declaredProps: fbUnit.config.props
    }
  }

  /** Referenced static part unit. */
  const part = requireUnit(ctx.project, 'part', node.part)
  if (part.config.kind !== 'part') return undefined
  /** Part configuration. */
  const cfg: IPartCodegenConfig = part.config
  /** Collision-safe imported component identifier. */
  const compName = ctx.imports.addUnique(unitImportSpec(ctx.file, part), cfg.component, part.id)
  return {
    tag: compName,
    free: cfg.layout === 'free',
    partForwardRef: cfg.forwardRef === true,
    partHasSubmitEvent: cfg.events.includes('submit'),
    partHocs: cfg.hocs ?? [],
    styleHooks: cfg.styleHooks ?? {},
    declaredProps: cfg.props
  }
}

/** Emits static props, DataTable columns/cells, and reactive `bind` props for one node. */
function emitNodeProps(
  ctx: IEmitPageCtx,
  node: ICodegenPageNode,
  name: string,
  hoisted: string[],
  lines: string[],
  props: string[],
  flags: INodeHoistFlags
): void {
  /** Set of prop names dynamically bound via `node.bind` (prevents duplicate JSX attributes). */
  const boundPropNames = new Set(Object.keys(node.bind ?? {}))

  for (const [prop, value] of Object.entries(node.props ?? {})) {
    if (boundPropNames.has(prop)) continue
    if (prop === 'columns' && Array.isArray(value)) {
      /** Column definitions array. */
      const cols = value as readonly IColumn[]
      /** Runtime column descriptors without compile-only `cell`/`template` fields. */
      const runtimeCols: Record<string, unknown>[] = []
      /** Hoisted `cells` map entries (`index: Component`). */
      const cellEntries: string[] = []
      for (let i = 0; i < cols.length; i += 1) {
        /** Current column. */
        const col = cols[i]
        const { cell: _cell, template: _tpl, ...runtimeCol } = col
        runtimeCols.push(runtimeCol)
        if (col.template !== undefined) {
          ctx.imports.add('react', 'memo')
          /** Generated memoized template cell name. */
          const tplName = `Cell_${name}_${i}`
          /** Inline JSX for the column template. */
          const tplJsx = emitColumnTemplateJsx(ctx, col.template)
          hoisted.push(
            `/** template "${col.template.id}" · column ${i} of "${node.id}" */`,
            `const ${tplName} = memo(function ${tplName}(cellProps: { readonly row: Record<string, unknown>; readonly value: unknown }) {\n  const item = cellProps.row\n  return ${tplJsx}\n}, (a, b) => a.row === b.row && a.value === b.value)`
          )
          cellEntries.push(`${i}: ${tplName}`)
        } else if (col.cell !== undefined) {
          /** Custom cell part unit. */
          const cellPart = requireUnit(ctx.project, 'part', col.cell)
          if (cellPart.config.kind === 'part') {
            /** Collision-safe cell component identifier. */
            const cellComp = ctx.imports.addUnique(
              unitImportSpec(ctx.file, cellPart),
              cellPart.config.component,
              cellPart.id
            )
            cellEntries.push(`${i}: ${cellComp}`)
          }
        }
      }
      hoisted.push(`const PROP_${name}_${ident(prop)} = ${JSON.stringify(runtimeCols)} as const`)
      props.push(`${prop}={PROP_${name}_${ident(prop)}}`)
      if (cellEntries.length > 0) {
        hoisted.push(`const CELLS_${name} = { ${cellEntries.join(', ')} } as const`)
        props.push(`cells={CELLS_${name}}`)
      }
    } else if (isCodegenI18nRef(value)) {
      flags.needT = true
      /** Optional interpolation arguments. */
      const args = value.args ? `, ${JSON.stringify(value.args)}` : ''
      props.push(`${prop}={t(${JSON.stringify(value.$t)}${args})}`)
    } else if (isCodegenItemRef(value)) {
      /** Row item lookup expression. */
      const expr =
        value.$item === true
          ? 'item'
          : `(item as Record<string, unknown>)?.[${JSON.stringify(value.$item)}]`
      props.push(`${prop}={${expr} as never}`)
    } else if (value !== null && typeof value === 'object') {
      hoisted.push(`const PROP_${name}_${ident(prop)} = ${JSON.stringify(value)} as const`)
      props.push(`${prop}={PROP_${name}_${ident(prop)}}`)
    } else {
      props.push(`${prop}={${JSON.stringify(value)}}`)
    }
  }

  for (const [prop, binding] of Object.entries(node.bind ?? {})) {
    lines.push(`  const ${ident(prop)} = ${emitBindingExpr(ctx, binding, flags)}`)
    props.push(`${prop}={${ident(prop)} as never}`)
  }
}

/** Emits `aria-*` and `data-*` attribute objects for one node. */
function emitNodeAttrs(
  ctx: IEmitPageCtx,
  node: ICodegenPageNode,
  name: string,
  hoisted: string[],
  lines: string[],
  props: string[],
  flags: INodeHoistFlags
): void {
  /** Combined `aria-*` and `data-*` pairs. */
  const attrPairs: [string, unknown][] = [
    ...Object.entries(node.aria ?? {}).map(([k, v]) => [`aria-${k}`, v] as [string, unknown]),
    ...Object.entries(node.data ?? {}).map(([k, v]) => [`data-${k}`, v] as [string, unknown])
  ]
  if (attrPairs.length === 0) return

  /** Bound attribute entries requiring runtime hooks. */
  const bound = attrPairs.filter(([, v]) => isCodegenBinding(v) && !isCodegenItemRef(v))
  /** Whether any attribute requires per-render memoization. */
  const dynamic = attrPairs.some(
    ([, v]) => isCodegenBinding(v) || isCodegenItemRef(v) || isCodegenI18nRef(v)
  )
  for (const [k, v] of bound) {
    lines.push(`  const attr_${ident(k)} = ${emitBindingExpr(ctx, v as ICodegenBinding, flags)}`)
  }
  /** Serialized object entries for `attrs`. */
  const entries = attrPairs.map(([k, v]) => {
    if (isCodegenItemRef(v)) {
      /** Row field lookup expression. */
      const expr =
        v.$item === true
          ? 'item'
          : `(item as Record<string, unknown>)?.[${JSON.stringify(v.$item)}]`
      return `${JSON.stringify(k)}: ${expr}`
    }
    if (isCodegenI18nRef(v)) {
      flags.needT = true
      /** Optional args literal. */
      const args = v.args ? `, ${JSON.stringify(v.args)}` : ''
      return `${JSON.stringify(k)}: t(${JSON.stringify(v.$t)}${args})`
    }
    if (isCodegenBinding(v)) return `${JSON.stringify(k)}: attr_${ident(k)}`
    return `${JSON.stringify(k)}: ${JSON.stringify(v)}`
  })
  if (!dynamic) {
    hoisted.push(`const ATTRS_${name} = { ${entries.join(', ')} } as const`)
    props.push(`attrs={ATTRS_${name}}`)
  } else {
    ctx.imports.add('react', 'useMemo')
    /** Dependency list for `attrs` memoization. */
    const depList = [
      ...bound.map(([k]) => `attr_${ident(k)}`),
      ...(attrPairs.some(([, v]) => isCodegenItemRef(v)) ? ['item'] : []),
      ...(attrPairs.some(([, v]) => isCodegenI18nRef(v)) ? ['t'] : [])
    ]
    lines.push(
      `  const attrs = useMemo(() => ({ ${entries.join(', ')} }), [${depList.join(', ')}])`
    )
    props.push('attrs={attrs}')
  }
}

/** Event emission result for one page node. */
type IEmitEventsResult = {
  /** True when at least one observer event needs an `obsRef`. */
  readonly needsObserverRef: boolean
  /** True when form `onSubmit` must wrap the rendered element in `<form onSubmit={onSubmit}>`. */
  readonly wrapFormSubmit: boolean
}

/** Emits event handlers (`on`) with modifiers, scheduling, observer pool, and form submit gating. */
function emitNodeEvents(
  ctx: IEmitPageCtx,
  node: ICodegenPageNode,
  inTemplate: boolean,
  formRefVar: string | undefined,
  partHasSubmitEvent: boolean,
  lines: string[],
  props: string[]
): IEmitEventsResult {
  /** True when at least one observer event needs an `obsRef`. */
  let needsObserverRef = false
  /** True when `node.on` already registered a `submit` handler. */
  let hasSubmitHandler = false
  /** True when form `onSubmit` should wrap the element in `<form onSubmit={onSubmit}>`. */
  let wrapFormSubmit = false

  for (const [event, wiring] of Object.entries(node.on ?? {})) {
    /** Normalized event chain. */
    const chain: ICodegenEventChain = normalizeEventChain(wiring)
    /** Sequential statements inside the async handler. */
    const body: string[] = []
    for (const step of chain.steps) {
      if (step.schedule && step.schedule !== 'sync') {
        ctx.imports.add(ctx.runtimeCore, 'waitSchedule')
        body.push(`await waitSchedule(${JSON.stringify(step.schedule)})`)
      }
      if ('effect' in step) {
        ctx.imports.add(relativeSpec(ctx.file, ctx.wiringFile), `run_${ident(step.effect)}`)
        /** Argument expression forwarded to the effect runner. */
        const argExpr = step.args !== undefined ? emitStepValue(step.args) : 'detail'
        body.push(`await run_${ident(step.effect)}(${argExpr})`)
      } else if ('locale' in step) {
        ctx.imports.add(relativeSpec(ctx.file, ctx.wiringFile), 'i18n')
        /** Locale value expression. */
        const valExpr = isEventRef(step.locale)
          ? 'String(detail ?? "")'
          : JSON.stringify(step.locale)
        body.push(`i18n.setLocale(${valExpr})`)
      } else {
        ctx.imports.add(relativeSpec(ctx.file, ctx.wiringFile), `store_${ident(step.set.store)}`)
        notePageStore(ctx, step.set.store)
        body.push(
          `store_${ident(step.set.store)}.setField(${JSON.stringify(step.set.select)}, ${emitStepValue(step.value)} as never)`
        )
      }
    }

    /** Joined handler statements. */
    const bodyStr = body.join('; ')
    /** True when the handler body references `detail`. */
    const usesDetail = /\bdetail\b/.test(bodyStr)

    /** Composed event handler expression, gated by `form.submit(...)` when on a form owner node. */
    let handler: string
    if (event === 'submit' && formRefVar !== undefined) {
      hasSubmitHandler = true
      handler = `async (detail?: unknown) => { (detail as { preventDefault?: () => void } | undefined)?.preventDefault?.(); await ${formRefVar}.submit(async () => { ${bodyStr} }) }`
    } else if (usesDetail) {
      handler = `async (detail?: unknown) => { ${bodyStr} }`
    } else {
      handler = `async () => { ${bodyStr} }`
    }

    for (const m of chain.modifiers ?? []) {
      /** Runtime helper name for this modifier. */
      const fnName = m.use === 'self' ? 'selfOnly' : m.use === 'key' ? 'keyFilter' : m.use
      ctx.imports.add(ctx.runtimeCore, fnName)
      if (m.use === 'once' || m.use === 'prevent' || m.use === 'stop' || m.use === 'self')
        handler = `${fnName}(${handler})`
      else if (m.use === 'key')
        handler = `${fnName}(${handler}, ${JSON.stringify(m.key ?? 'Enter')})`
      else handler = `${fnName}(${handler}, ${m.ms ?? 300})`
    }
    /** Hook dependency list. */
    const depItems: string[] = []
    if (inTemplate && /\bitem\b/.test(bodyStr)) depItems.push('item')
    if (inTemplate && /\bitemIndex\b/.test(bodyStr)) depItems.push('itemIndex')
    if (event === 'submit' && formRefVar === 'formRuntime') depItems.push('formRuntime')
    /** React event prop name. */
    const propName = handlerProp(event)
    /** Memoization hook choice (`useMemo` when wrapped with stateful modifiers). */
    const hook = (chain.modifiers?.length ?? 0) > 0 ? 'useMemo' : 'useCallback'
    ctx.imports.add('react', hook)
    lines.push(
      hook === 'useMemo'
        ? `  const ${propName} = useMemo(() => ${handler}, [${depItems.join(', ')}])`
        : `  const ${propName} = useCallback(${handler}, [${depItems.join(', ')}])`
    )
    if (chain.source || OBSERVER_EVENTS.has(event)) {
      needsObserverRef = true
      ctx.imports.add(ctx.runtimeReact, 'useObserverEvent')
      /** Observer source name. */
      const source = chain.source ?? event
      /** Serialized observer options. */
      const opts = chain.options ? `, ${JSON.stringify(chain.options)}` : ''
      lines.push(`  useObserverEvent(obsRef, ${JSON.stringify(source)}, ${propName}${opts})`)
    } else if (event === 'submit' && formRefVar !== undefined && !partHasSubmitEvent) {
      wrapFormSubmit = true
    } else {
      props.push(`${propName}={${propName}}`)
    }
  }

  // Automatic submit validation gating when `node.form.onSubmit` or referenced `defineForm.onSubmit` is declared.
  /** Referenced form unit config when `node.form.ref` is set. */
  const refFormCfg = node.form?.ref
    ? ctx.project.units.get(codegenUnitKey('form', node.form.ref))?.config
    : undefined
  /** Effective submit effect id for this form node. */
  const formOnSubmit =
    node.form?.onSubmit ?? (refFormCfg?.kind === 'form' ? refFormCfg.onSubmit : undefined)
  if (!hasSubmitHandler && formRefVar !== undefined && formOnSubmit) {
    ctx.imports.add('react', 'useCallback')
    ctx.imports.add(relativeSpec(ctx.file, ctx.wiringFile), `run_${ident(formOnSubmit)}`)
    /** Dependency list for form submit callback. */
    const deps = formRefVar === 'formRuntime' ? '[formRuntime]' : '[]'
    lines.push(
      `  const onSubmit = useCallback(async (detail?: unknown) => { (detail as { preventDefault?: () => void } | undefined)?.preventDefault?.(); await ${formRefVar}.submit(async (values) => { await run_${ident(formOnSubmit)}(values) }) }, ${deps})`
    )
    if (partHasSubmitEvent) {
      props.push('onSubmit={onSubmit}')
    } else {
      wrapFormSubmit = true
    }
  }

  return { needsObserverRef, wrapFormSubmit }
}

/** Emits node-level `FormRuntime` setup (`node.form`) and returns the runtime variable + scope id. */
function emitNodeFormSetup(
  ctx: IEmitPageCtx,
  formCfg: ICodegenNodeForm,
  name: string,
  declaredProps: Readonly<Record<string, unknown>>,
  hoisted: string[],
  lines: string[],
  props: string[]
): { readonly formVar: string; readonly formId: string | undefined } {
  /** Resolved form identifier passed to `FormProvider`. */
  const formId = formCfg.id ?? formCfg.ref
  /** Local variable referencing the active `FormRuntime`. */
  let formVar: string
  if (formCfg.ref) {
    formVar = `form_${ident(formCfg.ref)}`
    ctx.imports.add(relativeSpec(ctx.file, ctx.wiringFile), formVar)
  } else {
    formVar = 'formRuntime'
    ctx.imports.add(ctx.runtimeCore, 'FormRuntime')
    ctx.imports.add(ctx.runtimeCore, 'type IFormFieldConfig')
    ctx.imports.add('react', 'useMemo')
    ctx.imports.add('react', 'useEffect')
    hoisted.push(
      `const FORM_FIELDS_${name} = ${JSON.stringify(formCfg.fields ?? [])} as readonly IFormFieldConfig[]`
    )
    if (formCfg.store) {
      notePageStore(ctx, formCfg.store)
      ctx.imports.add(relativeSpec(ctx.file, ctx.wiringFile), `store_${ident(formCfg.store)}`)
      lines.push(
        `  const formRuntime = useMemo(() => new FormRuntime({ fields: FORM_FIELDS_${name}, initialValues: store_${ident(formCfg.store)}.get() }), [])`
      )
      lines.push(
        `  useEffect(() => store_${ident(formCfg.store)}.subscribe(() => { formRuntime.setValues(store_${ident(formCfg.store)}.get()) }), [formRuntime])`
      )
    } else {
      lines.push(
        `  const formRuntime = useMemo(() => new FormRuntime({ fields: FORM_FIELDS_${name} }), [])`
      )
    }
    lines.push(`  useEffect(() => () => formRuntime.dispose(), [formRuntime])`)
  }

  if ('form' in declaredProps) {
    ctx.imports.add(ctx.runtimeReact, 'useForm')
    lines.push(`  const formCtrl = useForm(${formVar})`)
    props.push('form={formCtrl}')
  }
  ctx.imports.add(ctx.runtimeReact, 'FormProvider')
  return { formVar, formId }
}

/**
 * Emits dynamic React Context provider lines when `node.context` is dynamic under `context:
 * 'react'`.
 */
function emitNodeDynamicContextSetup(
  ctx: IEmitPageCtx,
  contextId: string,
  lines: string[]
): { readonly ctxVar: string; readonly valVar: string } | undefined {
  if (resolveContextEngine(ctx.project) === 'tanstack') return undefined
  /** Context unit configuration. */
  const cfg = requireUnit(ctx.project, 'context', contextId).config
  if (cfg.kind !== 'context' || !cfg.dynamic) return undefined
  ctx.imports.add('react', 'useMemo')
  ctx.imports.add(ctx.runtimeReact, 'useSelect')
  ctx.imports.add(relativeSpec(ctx.file, ctx.wiringFile), `Context_${ident(contextId)}`)
  /** Field entries for provider value object. */
  const entries: string[] = []
  /** Memoization dependencies. */
  const deps: string[] = []
  for (const [field, src] of Object.entries(cfg.fields)) {
    notePageStore(ctx, src.store)
    ctx.imports.add(relativeSpec(ctx.file, ctx.wiringFile), `store_${ident(src.store)}`)
    /** Local reactive store slice variable. */
    const v = `prov_${ident(contextId)}_${ident(field)}`
    lines.push(
      `  const ${v} = useSelect(store_${ident(src.store)}, (s) => (s as Record<string, unknown>)[${JSON.stringify(src.select)}])`
    )
    entries.push(`${JSON.stringify(field)}: ${v}`)
    deps.push(v)
  }
  /** Memoized provider value variable. */
  const valVar = `provVal_${ident(contextId)}`
  lines.push(`  const ${valVar} = useMemo(() => ({ ${entries.join(', ')} }), [${deps.join(', ')}])`)
  return { ctxVar: `Context_${ident(contextId)}`, valVar }
}

/**
 * Prepends hoisted node-level hooks (`useT`, `useRouteParams`, `useRouteContext`, `useActiveForm`,
 * `extraLines`).
 */
function prependHoistedHooks(
  ctx: IEmitPageCtx,
  flags: INodeHoistFlags,
  needsObserverRef: boolean,
  lines: string[]
): void {
  /** Lines placed at the very top of the node function before any conditional early return. */
  const prefix: string[] = []
  if (flags.needT) {
    ctx.imports.add(ctx.runtimeReact, 'useT')
    ctx.imports.add(relativeSpec(ctx.file, ctx.wiringFile), 'i18n')
    prefix.push('  const t = useT(i18n)')
  }
  if (flags.needRouteParams) {
    ctx.imports.add(relativeSpec(ctx.file, ctx.routerFile), 'useRouteParams')
    prefix.push('  const routeParams = useRouteParams()')
  }
  if (flags.needRouteCtx) {
    ctx.imports.add(relativeSpec(ctx.file, ctx.routerFile), 'useRouteContext')
    prefix.push('  const routeCtx = useRouteContext()')
  }
  for (const [formKey, varName] of flags.activeForms) {
    /** Optional form id literal argument. */
    const arg = formKey.length > 0 ? JSON.stringify(formKey) : ''
    prefix.push(`  const ${varName} = useActiveForm(${arg})`)
  }
  if (needsObserverRef) {
    ctx.imports.add('react', 'useRef')
    prefix.push('  const obsRef = useRef<HTMLDivElement | null>(null)')
  }
  for (const extra of flags.extraLines) prefix.push(extra)
  if (prefix.length > 0) lines.unshift(...prefix)
}

/** Emits one memoized/HOC-wrapped React component per page node. */
function emitPageNode(
  ctx: IEmitPageCtx,
  node: ICodegenPageNode,
  parentFree: boolean,
  inTemplate: boolean
): void {
  /** Sanitized node identifier. */
  const name = ident(node.id)
  /** Module-level hoisted constants and cell components. */
  const hoisted: string[] = []
  /** Body statements inside `Node_<name>`. */
  const lines: string[] = []
  /** JSX props passed to the part component. */
  const props: string[] = []
  /** Hoisted hook requirements collected across bindings & conditions. */
  const flags: INodeHoistFlags = {
    needT: false,
    needRouteParams: false,
    needRouteCtx: false,
    activeForms: new Map(),
    extraLines: [],
    extraSeq: 0
  }

  /** Resolved static or dynamic part target. */
  const target = resolveNodeTarget(ctx, node, name, hoisted, lines, flags)
  if (!target) return

  /** Whether children run inside a list template item context. */
  const childInTemplate = inTemplate || node.template !== undefined
  for (const child of node.children ?? []) emitPageNode(ctx, child, target.free, childInTemplate)

  // Hooks layer (`defineHook`)
  for (const h of node.hooks ?? []) {
    /** Hook unit descriptor. */
    const hookUnit = requireUnit(ctx.project, 'hook', h.use)
    if (hookUnit.config.kind === 'hook') {
      ctx.imports.add(unitImportSpec(ctx.file, hookUnit), hookUnit.config.use)
      /** Hook argument literal. */
      const argExpr = h.args ? JSON.stringify(h.args) : ''
      lines.push(`  const hook_${ident(h.as)} = ${hookUnit.config.use}(${argExpr})`)
    }
  }

  // Node-level FormRuntime (`node.form`)
  const formSetup = node.form
    ? emitNodeFormSetup(ctx, node.form, name, target.declaredProps, hoisted, lines, props)
    : undefined
  if (formSetup) {
    flags.localFormVar = formSetup.formVar
    flags.localFormId = formSetup.formId
  }

  // Node-level dynamic React Context provider (`node.context`)
  const ctxProvSetup = node.context
    ? emitNodeDynamicContextSetup(ctx, node.context, lines)
    : undefined

  // `when` condition (evaluated after hooks to preserve React hook call order)
  let whenExpr: string | undefined
  if (node.when !== undefined) {
    whenExpr = emitConditionExpr(ctx, node.when, { n: 0 }, lines, flags)
  }

  // Props, columns, reactive `bind` (including dynamic layout props), and `aria`/`data` attrs
  emitNodeProps(ctx, node, name, hoisted, lines, props, flags)
  emitNodeAttrs(ctx, node, name, hoisted, lines, props, flags)

  // Static `className` and `style` (skipped if dynamically bound via `node.bind`)
  if (node.className && !(node.bind && 'className' in node.bind)) {
    props.push(`className={${JSON.stringify(node.className)}}`)
  }
  if (!(node.bind && 'style' in node.bind)) {
    /** Non-placement style entries. */
    const styleObj: Record<string, string | number> = {}
    for (const [k, v] of Object.entries(node.style ?? {})) {
      if (PLACEMENT_KEYS.has(k)) continue
      styleObj[k in target.styleHooks ? `--${k}` : k] = v
    }
    if (Object.keys(styleObj).length > 0) {
      hoisted.push(`const STYLE_${name} = ${JSON.stringify(styleObj)} as const`)
      props.push(`style={STYLE_${name}}`)
    }
  }

  // Events (`on`) + optional form submit gating
  const { needsObserverRef, wrapFormSubmit } = emitNodeEvents(
    ctx,
    node,
    inTemplate,
    formSetup?.formVar,
    target.partHasSubmitEvent,
    lines,
    props
  )

  // `template` list rows binding
  let rowsVar: string | undefined
  if (node.template !== undefined) {
    rowsVar = 'tplRows'
    lines.push(`  const ${rowsVar} = ${emitBindingExpr(ctx, node.template.rows, flags)}`)
  }

  // Hoist top-of-component hooks above any `when` guard
  prependHoistedHooks(ctx, flags, needsObserverRef, lines)

  // Dev recording (omitted in production builds)
  const boundKeys = Object.keys(node.bind ?? {})
  if (ctx.dev && boundKeys.length > 0 && !inTemplate) {
    ctx.imports.add(ctx.runtimeCore, 'devRecord')
    lines.push(
      `  devRecord(${JSON.stringify(node.id)}, { ${boundKeys.map((k) => `${JSON.stringify(k)}: ${ident(k)}`).join(', ')} })`
    )
  }

  // Conditional render guard after all hooks
  if (whenExpr !== undefined) lines.push(`  if (${negateConditionExpr(whenExpr)}) return null`)

  // Children JSX (regular or `template` `.map`)
  let childrenJsx = ''
  if (node.template !== undefined && rowsVar) {
    /** Key field on row items. */
    const keyField = node.template.itemKey
    /** Expression computing stable React `key`. */
    const keyExpr = keyField
      ? `String((item as Record<string, unknown>)?.[${JSON.stringify(keyField)}] ?? itemIndex)`
      : 'String(itemIndex)'
    /** Child node tags inside `.map(...)`. */
    const inner = (node.children ?? [])
      .map((c) => `<Node_${ident(c.id)} item={item} itemIndex={itemIndex} />`)
      .join('')
    if ((node.children?.length ?? 0) > 1) {
      ctx.imports.add('react', 'Fragment')
      childrenJsx = `{((Array.isArray(${rowsVar}) ? ${rowsVar} : []) as unknown[]).map((item, itemIndex) => <Fragment key={${keyExpr}}>${inner}</Fragment>)}`
    } else if ((node.children?.length ?? 0) === 1) {
      /** Single repeated child node. */
      const c = node.children![0]
      childrenJsx = `{((Array.isArray(${rowsVar}) ? ${rowsVar} : []) as unknown[]).map((item, itemIndex) => <Node_${ident(c.id)} key={${keyExpr}} item={item} itemIndex={itemIndex} />)}`
    }
  } else if (inTemplate) {
    childrenJsx = (node.children ?? [])
      .map((c) => `<Node_${ident(c.id)} item={item} itemIndex={itemIndex} />`)
      .join('')
  } else {
    childrenJsx = (node.children ?? []).map((c) => `<Node_${ident(c.id)} />`).join('')
  }

  /** Whether this node wraps in `forwardRef`. */
  const useForwardRef = node.forwardRef === true || target.partForwardRef
  if (useForwardRef) props.push('ref={ref as never}')

  /** Joined prop attribute list. */
  const propStr = props.length > 0 ? ` ${props.join(' ')}` : ''
  /** Inner React JSX element. */
  let element =
    childrenJsx === ''
      ? `<${target.tag}${propStr} />`
      : `<${target.tag}${propStr}>${childrenJsx}</${target.tag}>`

  if (wrapFormSubmit) {
    element = `<form onSubmit={onSubmit}>${element}</form>`
  }
  if (formSetup) {
    /** Optional `formId` attribute for named form scoping. */
    const idAttr = formSetup.formId ? ` formId={${JSON.stringify(formSetup.formId)}}` : ''
    element = `<FormProvider form={${formSetup.formVar}}${idAttr}>${element}</FormProvider>`
  }
  if (ctxProvSetup) {
    element = `<${ctxProvSetup.ctxVar}.Provider value={${ctxProvSetup.valVar}}>${element}</${ctxProvSetup.ctxVar}.Provider>`
  }
  if (node.boundary) {
    ctx.imports.add(ctx.runtimeReact, 'NodeErrorBoundary')
    /** Optional fallback text prop. */
    const fb = node.boundary.fallbackText
      ? ` fallbackText={${JSON.stringify(node.boundary.fallbackText)}}`
      : ''
    element = `<NodeErrorBoundary${fb}>${element}</NodeErrorBoundary>`
  }

  /** Style object for free-layout placement check. */
  const s = node.style ?? {}
  /** Free-layout absolute placement wrapper style when parent is `free`. */
  const place = parentFree
    ? `{ position: 'absolute', left: ${Number(s.x ?? 0)}, top: ${Number(s.y ?? 0)}${s.w === undefined ? '' : `, width: ${Number(s.w)}`}${s.h === undefined ? '' : `, height: ${Number(s.h)}`} }`
    : undefined
  /** Dev-only `data-node` / `data-part` marker attributes. */
  const marker = ctx.dev && !inTemplate ? ` data-node="${node.id}" data-part="${node.part}"` : ''
  /** Observer ref attribute when needed. */
  const obsRefAttr = needsObserverRef ? ' ref={obsRef}' : ''
  /** Final JSX returned by the node component. */
  const rendered = place
    ? `<div${marker}${obsRefAttr} style={${place}}>${element}</div>`
    : (ctx.dev && !inTemplate) || needsObserverRef
      ? `<div${marker}${obsRefAttr} style={{ display: 'contents' }}>${element}</div>`
      : element

  /** Check which template item props are actually referenced so generated TSX has zero unused vars. */
  const bodyRefText = `${lines.join('\n')}\n${props.join(' ')}\n${childrenJsx}`
  /** True when template `item` is referenced inside this node. */
  const usesItem = inTemplate && /\bitem\b/.test(bodyRefText)
  /** True when template `itemIndex` is referenced inside this node. */
  const usesItemIndex = inTemplate && /\bitemIndex\b/.test(bodyRefText)
  if (usesItem && usesItemIndex) {
    lines.unshift('  const { item, itemIndex } = nodeProps')
  } else if (usesItem) {
    lines.unshift('  const { item } = nodeProps')
  } else if (usesItemIndex) {
    lines.unshift('  const { itemIndex } = nodeProps')
  }

  /** Node props parameter name (prefixed with `_` when neither `item` nor `itemIndex` is used). */
  const tplParamName = usesItem || usesItemIndex ? 'nodeProps' : '_nodeProps'
  /** Parameter signature for the node function. */
  const paramSig = inTemplate
    ? useForwardRef
      ? `(${tplParamName}: { readonly item: unknown; readonly itemIndex: number }, ref: unknown)`
      : `(${tplParamName}: { readonly item: unknown; readonly itemIndex: number })`
    : useForwardRef
      ? '(_nodeProps: Record<string, never>, ref: unknown)'
      : '()'

  /** Composed component expression wrapped with forwardRef, memo, and custom HOCs. */
  let fnExpr = `function Node_${name}${paramSig} {\n${lines.join('\n')}${lines.length > 0 ? '\n' : ''}  return ${rendered}\n}`
  if (useForwardRef) {
    ctx.imports.add('react', 'forwardRef')
    fnExpr = `forwardRef(${fnExpr})`
  }
  if (node.memo !== false) {
    ctx.imports.add('react', 'memo')
    fnExpr = `memo(${fnExpr})`
  }
  /** Combined part + node custom HOC ids. */
  const allHocs = [...target.partHocs, ...(node.hocs ?? [])]
  for (const hocId of allHocs) {
    /** Custom HOC unit. */
    const hocUnit = requireUnit(ctx.project, 'hoc', hocId)
    if (hocUnit.config.kind === 'hoc') {
      ctx.imports.add(unitImportSpec(ctx.file, hocUnit), hocUnit.config.wrap)
      fnExpr = `${hocUnit.config.wrap}(${fnExpr})`
    }
  }

  ctx.out.push(
    [
      ...hoisted,
      `/** node "${node.id}" · part ${node.part} · ${ctx.page.path} */`,
      `const Node_${name} = ${fnExpr}`
    ].join('\n')
  )
}

/** Emits one generated page TSX module. */
export function emitPage(
  project: ICodegenProject,
  page: ICodegenPage,
  file: string,
  wiringFile: string,
  routerFile: string,
  runtimeCore: string,
  runtimeReact: string,
  dev: boolean
): string {
  /** Page emission context. */
  const ctx: IEmitPageCtx = {
    project,
    page,
    file,
    wiringFile,
    routerFile,
    runtimeCore,
    runtimeReact,
    dev,
    imports: new ImportCollector(),
    out: [],
    pageStores: new Set()
  }
  emitPageNode(ctx, page.root, false, false)

  if (page.onMount !== undefined) {
    ctx.imports.add('react', 'useEffect')
    ctx.imports.add(relativeSpec(file, wiringFile), `run_${ident(page.onMount)}`)
  }
  /** Page-scoped stores reset before first render (insertion order, O(n)). */
  const resets = [...ctx.pageStores]
  if (resets.length > 0) ctx.imports.add('react', 'useState')
  for (const s of resets) ctx.imports.add(relativeSpec(file, wiringFile), `store_${ident(s)}`)

  /** Exported page component source lines. */
  const pageLines = [
    `/** Page "${page.id}" (${page.path}). */`,
    `export function Page_${ident(page.id)}() {`,
    ...(resets.length === 0
      ? []
      : [`  useState(() => { ${resets.map((s) => `store_${ident(s)}.reset()`).join('; ')} })`]),
    ...(page.onMount === undefined
      ? []
      : [`  useEffect(() => { void run_${ident(page.onMount)}() }, [])`]),
    `  return <Node_${ident(page.root.id)} />`,
    '}'
  ]

  return `${fileHeader(project)}${ctx.imports.print()}\n\n${ctx.out.join('\n\n')}\n\n${pageLines.join('\n')}\n`
}
