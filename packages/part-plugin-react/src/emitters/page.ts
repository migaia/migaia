/**
 * Page & App orchestrator (`framework/react/emitters/page.ts`): Runs the pluggable
 * `ILayerEmitter[]` pipeline for each node, wraps per-mount `page` store Providers, and emits the
 * router-less `App` entry (browser history paths).
 */
import { dirname, join } from 'node:path'
import type { IAppRootWrapper, IPage, IPageNode, IProject } from '@migaia/part-host'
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
import { bindingExpr } from './bindings.ts'
import { emitPageDocumentEffect } from './document.ts'
import {
  DEFAULT_FRAGMENT_MAX_DEPTH,
  emitRecursiveFragmentWrapper,
  expandPageTree,
  expandRecursiveRoot,
  type IRecursiveRefs,
  resolveFragmentUnit
} from './fragments.ts'
import { emitComponentLayoutWrapper, resolvePageLayout } from './layouts.ts'
import { emitNodeChildren } from './template.ts'

/** Runtime module providing `FragmentDepthContext` to recursive fragment levels. */
const FRAGMENT_DEPTH_MODULE = RUNTIME_FRAGMENT_DEPTH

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
  if (node.form !== undefined) ctx.formStack.push(node)
  for (const child of node.children ?? [])
    emitNode(ctx, child, emitters, out, free, childInTemplate)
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
  const markerAttrs = ctx.dev && !inTemplate && part.config.marker === 'attrs'
  if (markerAttrs) state.extraAttrs.set('data-node', node.id).set('data-part', node.part)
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

  for (const layer of emitters) layer.afterHooks?.(ctx, state, node, part)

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
  const marker =
    ctx.dev && !inTemplate && !markerAttrs ? ` data-node="${node.id}" data-part="${node.part}"` : ''
  const obsRefAttr = state.needsObserverRef ? ' ref={obsRef}' : ''
  let rendered = place
    ? `<div${marker}${obsRefAttr} style={${place}}>${element}</div>`
    : (ctx.dev && !inTemplate && !markerAttrs) || state.needsObserverRef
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

  let fnExpr = `function Node_${state.name}${paramSig} {\n${state.lines.join('\n')}${state.lines.length > 0 ? '\n' : ''}  return ${rendered}\n}`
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
      `const Node_${state.name} = ${fnExpr}`
    ].join('\n')
  )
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
    emitBinding: (nodeState, binding) => bindingExpr(ctx, nodeState, binding)
  }
  const components: string[] = []
  /**
   * Recursive fragment ids referenced by this page tree, emitted as depth-safe `Fragment_<id>`
   * wrappers.
   */
  const recursiveRefs: IRecursiveRefs = new Map()
  /** Resolved page layout (none, metadata-tree expansion, or component wrapper). */
  const layoutRes = resolvePageLayout(project, page, recursiveRefs)
  /** Effective root node emitted for the page tree. */
  const effectiveRoot =
    layoutRes.kind === 'component'
      ? expandPageTree(project, page.root, new Set(), recursiveRefs)
      : expandPageTree(project, layoutRes.root, new Set(), recursiveRefs)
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
