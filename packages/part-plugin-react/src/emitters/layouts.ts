/**
 * Dual-mode `defineLayout` emitter (`framework/react/emitters/layouts.ts`):
 *
 * - Metadata-tree layouts (`defineLayout({ root, slots?, ... })`): substitutes page `root` +
 *   `layoutSlots` into declared slots and merges `aria`, `data`, `tabIndex`, `style`, `className`,
 *   `attrs`, and `layoutProps` (literals, `$t`, `$route`, store/derive bindings) directly into the
 *   expanded page node tree.
 * - Component layouts (`defineLayout({ component, slots?, ... })`): imports the layout React
 *   component and emits a memoized wrapper passing resolved `props`, `attrs` (`aria`/`data`/
 *   `tabIndex`/`attrs`), `style`, `className`, named slot JSX, and `children`.
 */
import {
  isBinding,
  isI18nRef,
  LAYOUT_PAGE_PREFIX,
  unitKey,
  type IBinding,
  childNodesOf,
  type ILayoutConfig,
  type IPage,
  type IPageNode,
  type IPartSlotOverride,
  type IProject,
  type IUnit
} from '@migaia/part-host'
import type { IEmittedNodeOwner } from '@migaia/part-host/emit'
import {
  ident,
  RUNTIME_REACT,
  spec,
  type INodeEmitState,
  type IPageEmitCtx
} from '../layer-emitter.ts'
import { bindingExpr } from './bindings.ts'
import {
  instantiateFragmentNode,
  normalizeSlotOverride,
  type IRecursiveRefs
} from '@migaia/part-host'

/** Resolution outcome of a page's optional `page.layout` declaration. */
export type IResolvedPageLayout =
  | { readonly kind: 'none'; readonly root: IPageNode }
  | {
      readonly kind: 'metadata'
      readonly root: IPageNode
      /** Owner (`layout:<id>`) and local id of each expanded layout node, by its expanded id. */
      readonly owners: ReadonlyMap<string, IEmittedNodeOwner>
    }
  | {
      readonly kind: 'component'
      readonly unit: IUnit
      readonly config: ILayoutConfig
      readonly slotNodes: Readonly<Record<string, IPageNode>>
    }

/** Picks the primary content slot name for a layout (`content` -> `default` -> first declared). */
function resolvePrimarySlotName(cfg: ILayoutConfig): string {
  const names = Array.isArray(cfg.slots)
    ? cfg.slots
    : cfg.slots !== undefined
      ? Object.keys(cfg.slots)
      : []
  if (names.includes('content')) return 'content'
  if (names.includes('default')) return 'default'
  return names[0] ?? 'content'
}

/**
 * Records the owner of every node of a layout tree under the id it gets when expanded with `prefix`
 * (slot placeholders are replaced by page content and keep the page's addresses).
 */
function collectLayoutOwners(
  node: IPageNode,
  prefix: string,
  ownerPage: string,
  out: Map<string, IEmittedNodeOwner>
): void {
  if (node.slot !== undefined) return
  out.set(`${prefix}__${node.id}`, { page: ownerPage, node: node.id })
  for (const child of childNodesOf(node)) collectLayoutOwners(child, prefix, ownerPage, out)
}

/** Merges optional class names without duplicating identical tokens. */
function mergeClassNames(...parts: readonly (string | undefined)[]): string | undefined {
  const filtered = parts.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
  return filtered.length > 0 ? filtered.join(' ') : undefined
}

/** Splits `layoutProps` into literal/`$t` props vs. reactive `IBinding` entries. */
function splitLayoutProps(layoutProps: Readonly<Record<string, unknown>> | undefined): {
  readonly props: Record<string, unknown>
  readonly bind: Record<string, IBinding>
} {
  const props: Record<string, unknown> = {}
  const bind: Record<string, IBinding> = {}
  for (const [k, v] of Object.entries(layoutProps ?? {})) {
    if (isBinding(v) && !isI18nRef(v)) {
      bind[k] = v
    } else {
      props[k] = v
    }
  }
  return { props, bind }
}

/**
 * Resolves `page.layout` into either no layout, an expanded metadata-tree root, or a component
 * layout descriptor with normalized named slots.
 */
export function resolvePageLayout(
  project: IProject,
  page: IPage,
  recursiveRefs: IRecursiveRefs
): IResolvedPageLayout {
  if (page.layout === undefined) return { kind: 'none', root: page.root }
  const unit = project.units.get(unitKey('layout', page.layout))
  if (unit === undefined || unit.config.kind !== 'layout') {
    return { kind: 'none', root: page.root }
  }
  const cfg = unit.config

  if (cfg.root !== undefined) {
    /** Primary slot name receiving `page.root`. */
    const primarySlot = resolvePrimarySlotName(cfg)
    /** Combined slot map: page `root` fills primary slot, `page.layoutSlots` fills extra slots. */
    const slots: Record<string, IPageNode | IPartSlotOverride> = {
      [primarySlot]: page.root,
      ...page.layoutSlots
    }
    const layoutRoot = cfg.root as unknown as IPageNode
    const prefix = `${page.id}__layout_${ident(unit.id)}`
    const expanded = instantiateFragmentNode(
      project,
      layoutRoot,
      prefix,
      slots,
      new Set(),
      recursiveRefs
    )
    if (expanded === undefined) return { kind: 'none', root: page.root }

    const { props: extraProps, bind: extraBind } = splitLayoutProps(page.layoutProps)
    const mergedClass = mergeClassNames(cfg.className, expanded.className, page.layoutClassName)
    const mergedStyle =
      cfg.style !== undefined || expanded.style !== undefined || page.layoutStyle !== undefined
        ? { ...cfg.style, ...expanded.style, ...page.layoutStyle }
        : undefined
    const mergedAria =
      cfg.aria !== undefined || expanded.aria !== undefined || page.layoutAria !== undefined
        ? { ...cfg.aria, ...expanded.aria, ...page.layoutAria }
        : undefined
    const mergedData =
      cfg.data !== undefined || expanded.data !== undefined || page.layoutData !== undefined
        ? { ...cfg.data, ...expanded.data, ...page.layoutData }
        : undefined
    const mergedAttrs =
      cfg.attrs !== undefined || expanded.attrs !== undefined || page.layoutAttrs !== undefined
        ? { ...cfg.attrs, ...expanded.attrs, ...page.layoutAttrs }
        : undefined
    const mergedTabIndex = page.layoutTabIndex ?? expanded.tabIndex ?? cfg.tabIndex
    const mergedProps =
      expanded.props !== undefined || Object.keys(extraProps).length > 0
        ? { ...expanded.props, ...extraProps }
        : undefined
    const mergedBind =
      expanded.bind !== undefined || Object.keys(extraBind).length > 0
        ? { ...expanded.bind, ...extraBind }
        : undefined

    /** Owners of the expanded layout nodes. */
    const owners = new Map<string, IEmittedNodeOwner>()
    collectLayoutOwners(layoutRoot, prefix, `${LAYOUT_PAGE_PREFIX}${unit.id}`, owners)
    return {
      kind: 'metadata',
      owners,
      root: {
        ...expanded,
        ...(mergedProps === undefined ? {} : { props: mergedProps }),
        ...(mergedBind === undefined ? {} : { bind: mergedBind }),
        ...(mergedClass === undefined ? {} : { className: mergedClass }),
        ...(mergedStyle === undefined ? {} : { style: mergedStyle }),
        ...(mergedAria === undefined ? {} : { aria: mergedAria }),
        ...(mergedData === undefined ? {} : { data: mergedData }),
        ...(mergedAttrs === undefined ? {} : { attrs: mergedAttrs }),
        ...(mergedTabIndex === undefined ? {} : { tabIndex: mergedTabIndex })
      }
    }
  }

  if (cfg.component !== undefined) {
    /** Normalized extra slot subtrees provided by `page.layoutSlots`. */
    const slotNodes: Record<string, IPageNode> = {}
    for (const [slotName, override] of Object.entries(page.layoutSlots ?? {})) {
      slotNodes[slotName] = normalizeSlotOverride(
        `${page.id}__layout_${ident(unit.id)}`,
        slotName,
        override
      )
    }
    return { kind: 'component', unit, config: cfg, slotNodes }
  }

  return { kind: 'none', root: page.root }
}

/**
 * Emits a React wrapper component `LayoutWrapper_<page>` for a component-mode `defineLayout`
 * passing resolved `props` (including `$route`/store/derive/`$t` bindings), `attrs` (`aria`,
 * `data`, `tabIndex`, raw `attrs`), `style`, `className`, named slots, and `children`.
 */
export function emitComponentLayoutWrapper(
  ctx: IPageEmitCtx,
  page: IPage,
  unit: IUnit,
  cfg: ILayoutConfig,
  slotNodes: Readonly<Record<string, IPageNode>>,
  out: string[]
): string {
  const layoutComp = `Layout_${ident(unit.id)}`
  const wrapperName = `LayoutWrapper_${ident(page.id)}`
  ctx.imports.add(spec(ctx.file, unit.file), `${cfg.component} as ${layoutComp}`)
  ctx.imports.add('react', 'memo')

  const state: INodeEmitState = {
    name: wrapperName,
    inTemplate: false,
    parentFree: false,
    hoisted: [],
    lines: [],
    props: [],
    nodeStoreVars: new Map(),
    nodeContextVars: new Map(),
    extraAttrs: new Map(),
    needT: false,
    needsObserverRef: false,
    needsMountedRef: false
  }

  // Emit layout props (literals, `$t`, `$route`, store/derive bindings).
  for (const [k, v] of Object.entries(page.layoutProps ?? {})) {
    if (isI18nRef(v)) {
      state.needT = true
      const args = v.args ? `, ${JSON.stringify(v.args)}` : ''
      state.props.push(`${k}={t(${JSON.stringify(v.$t)}${args})}`)
    } else if (isBinding(v)) {
      const varName = `lp_${ident(k)}`
      state.lines.push(`  const ${varName} = ${bindingExpr(ctx, state, v)}`)
      state.props.push(`${k}={${varName}}`)
    } else {
      state.props.push(`${k}={${JSON.stringify(v)}}`)
    }
  }

  // Merge raw attrs, tabIndex, aria, and data into `attrs`.
  const mergedAttrs = new Map<string, unknown>()
  for (const [k, v] of Object.entries({ ...cfg.attrs, ...page.layoutAttrs })) {
    mergedAttrs.set(k, v)
  }
  const tabIndexVal = page.layoutTabIndex ?? cfg.tabIndex
  if (tabIndexVal !== undefined) mergedAttrs.set('tabIndex', tabIndexVal)
  for (const [k, v] of Object.entries({ ...cfg.aria, ...page.layoutAria })) {
    mergedAttrs.set(k === 'role' ? 'role' : `aria-${k}`, v)
  }
  for (const [k, v] of Object.entries({ ...cfg.data, ...page.layoutData })) {
    mergedAttrs.set(`data-${k}`, v)
  }

  const attrPairs = [...mergedAttrs.entries()]
  if (attrPairs.length > 0) {
    let dynamic = false
    let usesI18n = false
    const bound: [string, IBinding][] = []
    for (const [k, v] of attrPairs) {
      if (isI18nRef(v)) {
        usesI18n = true
        dynamic = true
      } else if (isBinding(v)) {
        bound.push([k, v])
        dynamic = true
      }
    }
    for (const [k, v] of bound) {
      state.lines.push(`  const attr_${ident(k)} = ${bindingExpr(ctx, state, v)}`)
    }
    const entries = attrPairs.map(([k, v]) => {
      if (isI18nRef(v)) {
        state.needT = true
        const args = v.args ? `, ${JSON.stringify(v.args)}` : ''
        return `${JSON.stringify(k)}: t(${JSON.stringify(v.$t)}${args})`
      }
      if (isBinding(v)) return `${JSON.stringify(k)}: attr_${ident(k)}`
      return `${JSON.stringify(k)}: ${JSON.stringify(v)}`
    })
    if (!dynamic) {
      state.hoisted.push(`const ATTRS_${wrapperName} = { ${entries.join(', ')} } as const`)
      state.props.push(`attrs={ATTRS_${wrapperName}}`)
    } else {
      ctx.imports.add('react', 'useMemo')
      const depList = [...bound.map(([k]) => `attr_${ident(k)}`), ...(usesI18n ? ['t'] : [])]
      state.lines.push(
        `  const attrs = useMemo(() => ({ ${entries.join(', ')} }), [${depList.join(', ')}])`
      )
      state.props.push('attrs={attrs}')
    }
  }

  const mergedClass = mergeClassNames(cfg.className, page.layoutClassName)
  if (mergedClass !== undefined) state.props.push(`className={${JSON.stringify(mergedClass)}}`)

  const mergedStyle =
    cfg.style !== undefined || page.layoutStyle !== undefined
      ? { ...cfg.style, ...page.layoutStyle }
      : undefined
  if (mergedStyle !== undefined && Object.keys(mergedStyle).length > 0) {
    state.hoisted.push(`const STYLE_${wrapperName} = ${JSON.stringify(mergedStyle)} as const`)
    state.props.push(`style={STYLE_${wrapperName}}`)
  }

  for (const [slotName, slotNode] of Object.entries(slotNodes)) {
    state.props.push(`${slotName}={<Node_${ident(slotNode.id)} />}`)
  }

  if (state.needT) {
    ctx.imports.add(spec(ctx.file, RUNTIME_REACT), 'useT')
    ctx.imports.add(spec(ctx.file, ctx.wiringFile), 'i18n')
    state.lines.unshift('  const t = useT(i18n)')
  }

  const propStr = state.props.length > 0 ? ` ${state.props.join(' ')}` : ''
  const childJsx = `<Node_${ident(page.root.id)} />`
  out.push(
    [
      ...state.hoisted,
      `/** Layout wrapper "${unit.id}" for page "${page.id}". */`,
      `const ${wrapperName} = memo(function ${wrapperName}() {`,
      ...state.lines,
      `  return <${layoutComp}${propStr}>${childJsx}</${layoutComp}>`,
      '})'
    ].join('\n')
  )
  return wrapperName
}
