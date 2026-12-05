/**
 * Page & App orchestrator (`framework/react/emitters/page.ts`): Runs the pluggable
 * `ILayerEmitter[]` pipeline for each node, wraps per-mount `page` store Providers, and emits the
 * router-less `App` entry (browser history paths).
 */
import { dirname, join } from 'node:path'
import {
  isOverlayPart,
  nodeKey,
  nodeStyleScopeClass,
  type IAppRootWrapper,
  type IPage,
  type IPageNode,
  type IProject,
  type IUnit
} from '@migaia/part-host'
import {
  fileHeader,
  ident,
  Imports,
  notePageStore,
  requirePart,
  RUNTIME_FRAGMENT_DEPTH,
  RUNTIME_REACT,
  scopedStoresOfEffect,
  SelectorRegistry,
  spec,
  wrapGeneratedAppRoot,
  type ILayerEmitter,
  type INodeEmitState,
  type IPageEmitCtx
} from '../layer-emitter.ts'
import { hasNodeStyleLayers, ROW_INDEX_ATTR } from './attrs.ts'
import { bindingExpr } from './bindings.ts'
import { emitPageDocumentEffect } from './document.ts'
import {
  DEFAULT_FRAGMENT_MAX_DEPTH,
  emitRecursiveFragmentWrapper,
  expandPageTree,
  expandRecursiveRoot,
  type IRecursiveRefs,
  resolveFragmentUnit
} from '@migaia/part-host'
import { planLayoutTree } from './layout-plan.ts'
import { hookSignature } from './hook-identity.ts'
import { emitComponentLayoutWrapper, resolvePageLayout } from './layouts.ts'
import { emitNodeChildren } from './template.ts'

/** Runtime module providing `FragmentDepthContext` to recursive fragment levels. */
const FRAGMENT_DEPTH_MODULE = RUNTIME_FRAGMENT_DEPTH

/** Part prop keys inspected to synthesize dev-only preview state prop overrides generically. */
const PREVIEW_CAPABILITY_KEYS = ['disabled', 'loading', 'empty', 'rows', 'items', 'data'] as const

/** Extracts declared preview-capable prop flags from `part.config.props`. */
function collectPreviewCapabilities(part: IUnit): Readonly<Record<string, true>> | undefined {
  if (part.config.kind !== 'part') return undefined
  /** Declared prop schema keys on the part definition. */
  const partProps = part.config.props
  /** Capability flag map for dev preview prop synthesis. */
  const caps: Record<string, true> = {}
  /** Count of detected capabilities. */
  let count = 0
  // Bounded compile-time constant (`PREVIEW_CAPABILITY_KEYS` has 6 entries).
  for (const key of PREVIEW_CAPABILITY_KEYS) {
    if (key in partProps) {
      caps[key] = true
      count += 1
    }
  }
  return count > 0 ? caps : undefined
}

/** Extracts per-state `props` override maps from `node.states`, or `undefined` when empty. */
function collectNodeStateProps(
  node: IPageNode
): Readonly<Record<string, Readonly<Record<string, unknown>>>> | undefined {
  if (node.states === undefined) return undefined
  /** State -> prop override map. */
  const out: Record<string, Readonly<Record<string, unknown>>> = {}
  /** Number of states with non-empty prop overrides. */
  let count = 0
  for (const [stateName, spec] of Object.entries(node.states)) {
    if (spec?.props !== undefined && Object.keys(spec.props).length > 0) {
      out[stateName] = spec.props
      count += 1
    }
  }
  return count > 0 ? out : undefined
}

/**
 * Emits one page node (and first its children) by running the configured `ILayerEmitter[]`
 * pipeline.
 */
export function emitNode(
  ctx: IPageEmitCtx,
  node: IPageNode,
  emitters: readonly ILayerEmitter[],
  out: string[],
  parentFree: boolean,
  inTemplate: boolean
): void {
  if (node.fragment !== undefined && (!node.part || node.part.length === 0)) {
    /** Recursive fragment self-invocation rendered via depth-safe `Fragment_<fid>`. */
    const fid = ident(node.fragment)
    const sig = inTemplate
      ? '(nodeProps: { readonly item: any; readonly itemIndex: number })'
      : '()'
    const itemAttrs = inTemplate ? ' item={nodeProps.item} itemIndex={nodeProps.itemIndex}' : ''
    ctx.imports.add('react', 'useContext')
    ctx.imports.add(spec(ctx.file, FRAGMENT_DEPTH_MODULE), 'FragmentDepthContext')
    out.push(
      `/** recursive fragment ref "${node.id}" -> ${node.fragment} */`,
      `const Node_${ident(node.id)} = function Node_${ident(node.id)}${sig} { return <Fragment_${fid} depth={useContext(FragmentDepthContext) + 1}${itemAttrs} /> }`
    )
    return
  }
  const part = requirePart(ctx.project, node.part)
  if (part.config.kind !== 'part') return
  const free = part.config.layout === 'free'
  const childInTemplate = inTemplate || node.template !== undefined
  /** Page nodes in this part's named slots, rendered once per node, not per template row. */
  const slotted = slottedNodeEntries(node)
  if (node.form !== undefined) ctx.formStack.push(node)
  for (const child of node.children ?? [])
    emitNode(ctx, child, emitters, out, free, childInTemplate)
  for (const [, slotNode] of slotted) emitNode(ctx, slotNode, emitters, out, false, inTemplate)
  if (node.form !== undefined) ctx.formStack.pop()

  const compName = `Part_${ident(part.id)}`
  ctx.imports.add(spec(ctx.file, part.file), `${part.config.component} as ${compName}`)

  const state: INodeEmitState = {
    name: ident(node.id),
    inTemplate,
    parentFree,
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

  /** True when dev markers ride on the part root via `attrs` instead of a wrapper `<div>`. */
  const markerAttrs = ctx.dev && part.config.marker === 'attrs'
  /** True when dev-only live interaction-state preview hooks are emitted for this node. */
  const devPreview = ctx.dev && !inTemplate
  /** Owner of a node the page does not own itself (a layout tree region). */
  const owner = ctx.layoutPlan?.owners.get(node.id)
  /** Canonical address of the node (`node:layout:<id>/…` inside a layout tree). */
  const address =
    owner === undefined ? nodeKey(ctx.page.id, node.id) : nodeKey(owner.page, owner.node)
  if (markerAttrs) {
    state.extraAttrs.set('data-node', node.id).set('data-part', node.part)
    state.extraAttrs.set('data-address', address)
    if (inTemplate) state.extraAttrs.set('data-item-index', ROW_INDEX_ATTR)
  }
  for (const layer of emitters) layer.beforeRender?.(ctx, state, node, part)
  for (const layer of emitters) layer.emit?.(ctx, state, node, part)

  if (state.needsMountedRef) {
    ctx.imports.add('react', 'useEffect')
    ctx.imports.add('react', 'useRef')
    state.lines.unshift(
      '  const mountedRef = useRef(true)',
      '  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false } }, [])'
    )
  }
  if (state.needsObserverRef) {
    ctx.imports.add('react', 'useRef')
    state.lines.unshift('  const obsRef = useRef<HTMLDivElement | null>(null)')
  }
  if (state.needT) {
    ctx.imports.add(spec(ctx.file, RUNTIME_REACT), 'useT')
    ctx.imports.add(spec(ctx.file, ctx.wiringFile), 'i18n')
    state.lines.unshift('  const t = useT(i18n)')
  }
  if (devPreview) {
    ctx.imports.add(spec(ctx.file, RUNTIME_REACT), 'usePreviewState')
    state.lines.unshift(`  const previewState = usePreviewState(${JSON.stringify(node.id)})`)
    /** Preview-capable prop flags declared by this part. */
    const previewCaps = collectPreviewCapabilities(part)
    /** Explicit per-state prop overrides declared in `node.states`. */
    const stateProps = collectNodeStateProps(node)
    if (previewCaps !== undefined || stateProps !== undefined) {
      ctx.imports.add('react', 'useMemo')
      ctx.imports.add(spec(ctx.file, RUNTIME_REACT), 'resolvePreviewStateProps')
      let statePropsArg = 'undefined'
      if (stateProps !== undefined) {
        statePropsArg = `STATE_PROPS_${state.name}`
        state.hoisted.push(`const ${statePropsArg} = ${JSON.stringify(stateProps)} as const`)
      }
      let capsArg = 'undefined'
      if (previewCaps !== undefined) {
        capsArg = `PREVIEW_CAPS_${state.name}`
        state.hoisted.push(`const ${capsArg} = ${JSON.stringify(previewCaps)} as const`)
      }
      state.lines.push(
        `  const previewProps = useMemo(() => resolvePreviewStateProps(previewState, ${statePropsArg}, ${capsArg}), [previewState])`
      )
      state.props.push('{...(previewProps as any)}')
    }
    // Spread after the node's own props, so the editor's open preview wins over `open` bindings.
    if (part.config.kind === 'part' && isOverlayPart(part.config)) {
      ctx.imports.add(spec(ctx.file, RUNTIME_REACT), 'usePreviewOpenProps')
      state.lines.push(`  const previewOpen = usePreviewOpenProps(${JSON.stringify(node.id)})`)
      state.props.push('{...(previewOpen as any)}')
    }
  }

  for (const layer of emitters) layer.afterHooks?.(ctx, state, node, part)
  pushRegionProps(ctx, state, node)
  pushSlotProps(state, slotted, inTemplate)

  const childrenJsx = emitNodeChildren(ctx, node, inTemplate, state.rowsVar, state.rowSub)
  const useForwardRef = node.forwardRef === true || part.config.forwardRef === true
  if (useForwardRef) state.props.push('ref={ref as any}')

  const propStr = state.props.length > 0 ? ` ${state.props.join(' ')}` : ''
  let element =
    childrenJsx === ''
      ? `<${compName}${propStr} />`
      : `<${compName}${propStr}>${childrenJsx}</${compName}>`

  for (const layer of emitters) {
    if (layer.name !== 'hooks' && layer.wrapElement) {
      element = layer.wrapElement(ctx, state, node, part, element)
    }
  }

  const s = node.style ?? {}
  const place = parentFree
    ? `{ position: 'absolute', left: ${Number(s.x ?? 0)}, top: ${Number(s.y ?? 0)}${s.w === undefined ? '' : `, width: ${Number(s.w)}`}${s.h === undefined ? '' : `, height: ${Number(s.h)}`} }`
    : undefined
  /**
   * Scoped node style class copied onto dev wrapper divs so responsive/state CSS targets
   * `[data-node]` even without `marker: 'attrs'`.
   */
  const wrapperScopeAttr =
    devPreview && !markerAttrs && hasNodeStyleLayers(node)
      ? ` className={${JSON.stringify(nodeStyleScopeClass(ctx.page.id, node.id))}}`
      : ''
  /** Dev preview-state attribute placed on wrapper divs alongside `data-node`. */
  const wrapperPreviewAttr = devPreview && !markerAttrs ? ' data-preview-state={previewState}' : ''
  /**
   * Dev row position of a node inside a list template: every row renders the same node, so an
   * address plus `data-item-index` names one rendered row.
   */
  const rowIndexAttr = inTemplate ? ' data-item-index={nodeProps.itemIndex}' : ''
  const marker =
    ctx.dev && !markerAttrs
      ? ` data-node="${node.id}" data-part="${node.part}" data-address="${address}"${rowIndexAttr}${wrapperPreviewAttr}${wrapperScopeAttr}`
      : ''
  const obsRefAttr = state.needsObserverRef ? ' ref={obsRef}' : ''
  let rendered = place
    ? `<div${marker}${obsRefAttr} style={${place}}>${element}</div>`
    : (ctx.dev && !markerAttrs) || state.needsObserverRef
      ? `<div${marker}${obsRefAttr} style={{ display: 'contents' }}>${element}</div>`
      : element

  for (const layer of emitters) {
    if (layer.name === 'hooks' && layer.wrapElement) {
      rendered = layer.wrapElement(ctx, state, node, part, rendered)
    }
  }

  const paramSig = inTemplate
    ? useForwardRef
      ? '(nodeProps: { readonly item: any; readonly itemIndex: number }, ref: unknown)'
      : '(nodeProps: { readonly item: any; readonly itemIndex: number })'
    : useForwardRef
      ? '(_nodeProps: Record<string, never>, ref: unknown)'
      : '()'

  /** Body of the node component. */
  const body = `${state.lines.join('\n')}${state.lines.length > 0 ? '\n' : ''}  return ${rendered}\n`
  /**
   * Declared name: in dev it carries the hook order, so Fast Refresh mounts a node whose hooks
   * changed anew instead of running the new hooks over the old state.
   */
  const declared = ctx.dev ? `Node_${state.name}_h${hookSignature(body)}` : `Node_${state.name}`
  let fnExpr = `function ${declared}${paramSig} {\n${body}}`
  if (useForwardRef) {
    ctx.imports.add('react', 'forwardRef')
    fnExpr = `forwardRef(${fnExpr})`
  }
  if (node.memo !== false) {
    ctx.imports.add('react', 'memo')
    fnExpr = `memo(${fnExpr})`
  }

  out.push(
    [
      ...state.hoisted,
      `/** node "${node.id}" · part ${node.part} · ${ctx.page.path} */`,
      `const ${declared} = ${fnExpr}`,
      ...(declared === `Node_${state.name}` ? [] : [`const Node_${state.name} = ${declared}`])
    ].join('\n')
  )
}

/**
 * Named slots of a part node that hold page nodes, as `[slot, node]` pairs in declaration order; `{
 * part, props }` overrides have no node of their own and are skipped.
 */
function slottedNodeEntries(node: IPageNode): [string, IPageNode][] {
  /** Slot entries holding page nodes. */
  const entries: [string, IPageNode][] = []
  if (node.fragment !== undefined) return entries
  for (const [name, value] of Object.entries(node.slots ?? {})) {
    if (typeof (value as { id?: unknown }).id === 'string') entries.push([name, value as IPageNode])
  }
  return entries
}

/**
 * Passes each slotted node to its part as a JSX prop named after the slot (`trigger={<Node_x />}`),
 * forwarding the template row inside a template.
 */
function pushSlotProps(
  state: INodeEmitState,
  slotted: readonly (readonly [string, IPageNode])[],
  inTemplate: boolean
): void {
  /** Row props forwarded to a slotted node rendered inside a template. */
  const rowAttrs = inTemplate ? ' item={item} itemIndex={itemIndex}' : ''
  for (const [name, slotNode] of slotted)
    state.props.push(`${name}={<Node_${ident(slotNode.id)}${rowAttrs} />}`)
}

/**
 * Passes the generator-provided props of a resizable region (`storageKey`, `trackVar`, `edge`); a
 * prop the metadata sets itself is left to the props layer.
 */
function pushRegionProps(ctx: IPageEmitCtx, state: INodeEmitState, node: IPageNode): void {
  /** Generator-provided props of this node. */
  const props = ctx.layoutPlan?.regionProps.get(node.id)
  if (props === undefined) return
  for (const [name, value] of Object.entries(props)) {
    if (node.props?.[name] === undefined) state.props.push(`${name}={${JSON.stringify(value)}}`)
  }
}

/**
 * Emits one page module with hoisted selectors, per-mount `page` store Providers, and memoized
 * nodes.
 */
export function emitPage(
  project: IProject,
  page: IPage,
  file: string,
  wiringFile: string,
  dev: boolean,
  emitters: readonly ILayerEmitter[]
): string {
  const components: string[] = []
  /**
   * Recursive fragment ids referenced by this page tree, emitted as depth-safe `Fragment_<id>`
   * wrappers.
   */
  const recursiveRefs: IRecursiveRefs = new Map()
  /** Resolved page layout (none, metadata-tree expansion, or component wrapper). */
  const layoutRes = resolvePageLayout(project, page, recursiveRefs)
  /** Expanded page tree, then its layout plan (reading order, tracks, owners). */
  const { root: effectiveRoot, plan: layoutPlan } = planLayoutTree(
    project,
    page.id,
    layoutRes.kind === 'component'
      ? expandPageTree(project, page.root, new Set(), recursiveRefs)
      : expandPageTree(project, layoutRes.root, new Set(), recursiveRefs),
    layoutRes.kind === 'metadata' ? layoutRes.owners : new Map()
  )
  const ctx: IPageEmitCtx = {
    project,
    page,
    file,
    wiringFile,
    imports: new Imports(),
    selectors: new SelectorRegistry(),
    dev,
    pageStores: new Set(),
    layerEmitters: emitters,
    formStack: [],
    emitBinding: (nodeState, binding) => bindingExpr(ctx, nodeState, binding),
    layoutPlan
  }
  emitNode(ctx, effectiveRoot, emitters, components, false, false)

  /** Optional component-mode layout wrapper identifier rendered at the page root. */
  let layoutWrapperName: string | undefined
  if (layoutRes.kind === 'component') {
    const expandedSlots: Record<string, IPageNode> = {}
    for (const [slotName, slotNode] of Object.entries(layoutRes.slotNodes)) {
      const expandedSlot = expandPageTree(project, slotNode, new Set(), recursiveRefs)
      expandedSlots[slotName] = expandedSlot
      emitNode(ctx, expandedSlot, emitters, components, false, false)
    }
    layoutWrapperName = emitComponentLayoutWrapper(
      ctx,
      page,
      layoutRes.unit,
      layoutRes.config,
      expandedSlots,
      components
    )
  }
  for (const [fragId, hostSlots] of recursiveRefs) {
    const frag = resolveFragmentUnit(project, fragId)
    if (frag === undefined) continue
    const wrapperRootId = `${ident(fragId)}__recursive_root`
    const subRoot = expandRecursiveRoot(project, frag, wrapperRootId, hostSlots, recursiveRefs)
    if (subRoot === undefined) continue
    emitNode(ctx, subRoot, emitters, components, false, true)
    ctx.imports.add('react', 'memo')
    components.push(
      emitRecursiveFragmentWrapper(
        frag.id,
        wrapperRootId,
        frag.definition.maxDepth ?? DEFAULT_FRAGMENT_MAX_DEPTH
      )
    )
  }

  const wiringSpec = spec(file, wiringFile)
  const mount = page.onMount
  const mountScoped = mount === undefined ? [] : scopedStoresOfEffect(project, mount)
  for (const s of mountScoped) notePageStore(ctx, s)

  const pageStoreIds = [...ctx.pageStores]
  const pageLines: string[] = []
  for (const s of pageStoreIds) {
    const sid = ident(s)
    ctx.imports.add(spec(file, RUNTIME_REACT), 'useStoreInstance')
    ctx.imports.add(wiringSpec, `createStore_${sid}`)
    ctx.imports.add(wiringSpec, `StoreContext_${sid}`)
    pageLines.push(`  const pageStore_${sid} = useStoreInstance(createStore_${sid})`)
  }

  emitPageDocumentEffect(ctx, page, pageLines)

  if (mount !== undefined) {
    ctx.imports.add('react', 'useEffect')
    ctx.imports.add(wiringSpec, `run_${ident(mount)}`)
    if (mountScoped.length === 0) {
      pageLines.push(`  useEffect(() => { void run_${ident(mount)}() }, [])`)
    } else {
      const scopedObj = mountScoped.map((s) => `'${s}': pageStore_${ident(s)}`).join(', ')
      const deps = mountScoped.map((s) => `pageStore_${ident(s)}`).join(', ')
      pageLines.push(
        `  useEffect(() => { void run_${ident(mount)}(undefined, { ${scopedObj} }) }, [${deps}])`
      )
    }
  }

  let rootJsx =
    layoutWrapperName !== undefined
      ? `<${layoutWrapperName} />`
      : `<Node_${ident(effectiveRoot.id)} />`
  for (let i = pageStoreIds.length - 1; i >= 0; i -= 1) {
    const sid = ident(pageStoreIds[i])
    rootJsx = `<StoreContext_${sid}.Provider value={pageStore_${sid}}>${rootJsx}</StoreContext_${sid}.Provider>`
  }

  const pageComponent = [
    `/** Page "${page.id}" (${page.path}). */`,
    `export function Page_${ident(page.id)}() {`,
    ...pageLines,
    `  return ${rootJsx}`,
    '}'
  ]

  const selectorDecls = ctx.selectors.declarations()
  const sections = [
    ...(selectorDecls.length > 0 ? [selectorDecls.join('\n')] : []),
    ...components,
    pageComponent.join('\n')
  ]
  return `${fileHeader(project)}${ctx.imports.print()}\n\n${sections.join('\n\n')}\n`
}

/** Route of a page in the router-less fallback App: its `route`, else `/<id>`. */
function routeOf(page: IPage): string {
  return page.route ?? `/${page.id}`
}

/**
 * Emits the router-less fallback app entry (history paths) and wraps it in any plugin root
 * wrappers.
 */
export function emitApp(
  project: IProject,
  file: string,
  rootWrappers: readonly IAppRootWrapper[] = []
): string {
  const imports = new Imports()
  imports.add('react', 'Suspense')
  imports.add('react', 'lazy')
  imports.add('react', 'useEffect')
  imports.add('react', 'useState')
  const defaultPage = project.pages.find((p) => p.route === '/') ?? project.pages[0]
  const lazyDecls: string[] = []
  const entries: string[] = []
  for (const page of project.pages) {
    const pageSpec = spec(file, join(dirname(file), 'pages', `${page.id}.tsx`))
    const compName = `Page_${ident(page.id)}`
    if (page.id === defaultPage?.id) {
      imports.add(pageSpec, compName)
      entries.push(`  ${JSON.stringify(routeOf(page))}: ${compName},`)
    } else {
      const lazyName = `Lazy_${ident(page.id)}`
      lazyDecls.push(
        `const ${lazyName} = lazy(() => import(${JSON.stringify(pageSpec)}).then((m) => ({ default: m.${compName} })))`
      )
      entries.push(`  ${JSON.stringify(routeOf(page))}: ${lazyName},`)
    }
  }
  const lazyBlock = lazyDecls.length > 0 ? `\n${lazyDecls.join('\n')}\n` : ''
  const raw = `${fileHeader(project)}${imports.print()}
${lazyBlock}
const PAGES = {
${entries.join('\n')}
} as const

/** Current route from the browser history path (falls back to the default page route). */
const current = () => (location.pathname in PAGES ? location.pathname : ${JSON.stringify(defaultPage === undefined ? '/' : routeOf(defaultPage))})

export function App() {
  const [route, setRoute] = useState(current)
  useEffect(() => {
    const onPop = () => setRoute(current())
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  }, [])
  const Page = PAGES[route as keyof typeof PAGES]
  return Page ? <Suspense fallback={null}><Page /></Suspense> : null
}
`
  return wrapGeneratedAppRoot(raw, file, rootWrappers)
}
