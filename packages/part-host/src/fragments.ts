/**
 * Declarative fragment expansion & named slot substitution
 * (`framework/react/emitters/fragments.ts`):
 *
 * - Expands non-recursive fragments in place with unique prefixed node ids;
 * - Replaces `{ slot: '<name>' }` placeholders with caller-provided `node.slots[name]` subtrees or `{
 *   part: '<id>', props? }` overrides (emitted in place);
 * - Replaces `{ $prop: '<name>', default? }` prop values inside a fragment with the host's prop of
 *   that name, its default, or nothing; a host prop a reference consumes is not merged onto the
 *   root;
 * - Detects recursive fragments (e.g. `shadcn:tree`) and emits depth-guarded recursive React
 *   components `Fragment_<fid>` so metadata recursion never causes infinite codegen expansion.
 */
import type { IFragmentUnit, IPageNode, IPartSlotOverride, IProject } from './scan.ts'
import { ident } from './emit/kit.ts'
import { isSlotNode, placeholderSlotOf } from './page-tree.ts'

/** Slots a host passed to a fragment usage (`node.slots`). */
export type IHostSlots = Readonly<Record<string, IPageNode | IPartSlotOverride>> | undefined

/**
 * Recursive fragment ids found while expanding a page, each with the slots of the host that started
 * it.
 */
export type IRecursiveRefs = Map<string, IHostSlots>

/**
 * Fragment prop reference: a prop value inside a fragment that takes the host node's prop `$prop`,
 * or `default` when the host does not set it.
 */
export type IFragmentPropRef = { readonly $prop: string; readonly default?: unknown }

/** Host props of the fragment usage being expanded; `undefined` outside a fragment. */
type IHostProps = Readonly<Record<string, unknown>> | undefined

/** True when `value` is a `{ $prop }` fragment prop reference. */
export function isFragmentPropRef(value: unknown): value is IFragmentPropRef {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    typeof (value as { $prop?: unknown }).$prop === 'string'
  )
}

/**
 * Returns `props` with every fragment prop reference replaced by the host value or its default; a
 * reference with neither is dropped. Outside a fragment (`hostProps` undefined) props are kept.
 */
function resolvePropRefs(
  props: Readonly<Record<string, unknown>> | undefined,
  hostProps: IHostProps
): Readonly<Record<string, unknown>> | undefined {
  if (props === undefined || hostProps === undefined) return props
  /** Props with references resolved. */
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(props)) {
    if (!isFragmentPropRef(value)) {
      out[key] = value
      continue
    }
    /** Host value, else the reference default. */
    const resolved = hostProps[value.$prop] ?? value.default
    if (resolved !== undefined) out[key] = resolved
  }
  return out
}

/**
 * Adds to `out` the prop names that references under `node` consume, stopping at nested fragment
 * usages (their own props are resolved against this fragment's host first, so they count too).
 */
export function collectPropRefNames(node: IPageNode, out: Set<string>): void {
  for (const value of Object.values(node.props ?? {}))
    if (isFragmentPropRef(value)) out.add(value.$prop)
  for (const child of node.children ?? []) collectPropRefNames(child, out)
  for (const slot of Object.values(node.slots ?? {}))
    if (isSlotNode(slot)) collectPropRefNames(slot, out)
}

/** Default maximum recursion depth guarding recursive fragments at runtime. */
export const DEFAULT_FRAGMENT_MAX_DEPTH = 16

/**
 * Resolves a qualified (`shadcn:tree`) or unqualified (`tree`) fragment reference from
 * `project.fragments`.
 */
export function resolveFragmentUnit(project: IProject, ref: string): IFragmentUnit | undefined {
  /** Direct lookup by canonical fragment id. */
  const direct = project.fragments.get(ref)
  if (direct !== undefined) return direct
  if (ref.includes(':')) return undefined
  /** Unqualified fallback matching `localId` when unique. */
  let found: IFragmentUnit | undefined
  for (const unit of project.fragments.values()) {
    if (unit.localId === ref) {
      if (found !== undefined) return undefined
      found = unit
    }
  }
  return found
}

/**
 * Normalizes a slot override (`IPageNode` or `{ part, props?, bind?, on?, children? }`) into an
 * `IPageNode`.
 */
export function normalizeSlotOverride(
  hostId: string,
  slotName: string,
  override: IPageNode | IPartSlotOverride
): IPageNode {
  if ('id' in override && typeof override.id === 'string' && override.id.length > 0) {
    return override
  }
  return {
    id: `${hostId}__slot_${ident(slotName)}`,
    part: override.part,
    ...(override.props === undefined ? {} : { props: override.props }),
    ...(override.bind === undefined ? {} : { bind: override.bind }),
    ...(override.on === undefined ? {} : { on: override.on }),
    ...(override.children === undefined ? {} : { children: override.children })
  }
}

/**
 * Rewrites node ids under a fragment or layout tree with a host prefix and substitutes `{ slot:
 * '<name>' }` nodes.
 */
export function instantiateFragmentNode(
  project: IProject,
  node: IPageNode,
  prefix: string,
  slots: Readonly<Record<string, IPageNode | IPartSlotOverride>> | undefined,
  activeStack: ReadonlySet<string>,
  recursiveRefs: IRecursiveRefs,
  hostProps?: IHostProps
): IPageNode | undefined {
  if (node.slot !== undefined) {
    /** Caller-provided subtree or part override for this named slot. */
    const provided = slots?.[node.slot]
    if (provided === undefined) return undefined
    return expandPageTree(
      project,
      normalizeSlotOverride(prefix, node.slot, provided),
      activeStack,
      recursiveRefs
    )
  }

  /** Node id scoped under `prefix` to guarantee unique emitted `Node_*` identifiers. */
  const scopedId = `${prefix}__${node.id}`
  /** Node props with fragment prop references resolved against the host. */
  const props = resolvePropRefs(node.props, hostProps)

  if (node.fragment !== undefined) {
    const target = resolveFragmentUnit(project, node.fragment)
    if (target !== undefined && activeStack.has(target.id)) {
      if (!recursiveRefs.has(target.id)) recursiveRefs.set(target.id, slots)
      return { ...node, id: scopedId, part: '' }
    }
    /** Slots passed on, with the host's slots in place of their placeholders. */
    const passedOn =
      node.slots === undefined
        ? undefined
        : instantiatePartSlots(
            project,
            node.slots,
            prefix,
            slots,
            activeStack,
            recursiveRefs,
            hostProps
          )
    return expandFragmentUsage(
      project,
      {
        ...node,
        id: scopedId,
        ...(props === undefined ? {} : { props }),
        ...(passedOn === undefined ? {} : { slots: passedOn })
      },
      activeStack,
      recursiveRefs
    )
  }

  /** Expanded children with omitted optional slots filtered out. */
  let nextChildren: IPageNode[] | undefined
  if (node.children !== undefined && node.children.length > 0) {
    nextChildren = []
    for (const child of node.children) {
      const expanded = instantiateFragmentNode(
        project,
        child,
        prefix,
        slots,
        activeStack,
        recursiveRefs,
        hostProps
      )
      if (expanded !== undefined) nextChildren.push(expanded)
    }
  }
  /** Part slots with their nodes scoped and expanded like children. */
  const nextSlots =
    node.slots === undefined
      ? undefined
      : instantiatePartSlots(
          project,
          node.slots,
          prefix,
          slots,
          activeStack,
          recursiveRefs,
          hostProps
        )
  return {
    ...node,
    id: scopedId,
    ...(props === undefined ? {} : { props }),
    ...(nextChildren === undefined ? {} : { children: nextChildren }),
    ...(nextSlots === undefined ? {} : { slots: nextSlots })
  }
}

/**
 * Scopes and expands the node-valued slots of a part node or nested fragment inside a fragment
 * tree; a placeholder takes the host's slot, and part overrides are kept as they are.
 */
function instantiatePartSlots(
  project: IProject,
  partSlots: Readonly<Record<string, IPageNode | IPartSlotOverride>>,
  prefix: string,
  hostSlots: Readonly<Record<string, IPageNode | IPartSlotOverride>> | undefined,
  activeStack: ReadonlySet<string>,
  recursiveRefs: IRecursiveRefs,
  hostProps: IHostProps
): Record<string, IPageNode | IPartSlotOverride> {
  /** Expanded slot map. */
  const out: Record<string, IPageNode | IPartSlotOverride> = {}
  for (const [name, value] of Object.entries(partSlots)) {
    /** Slot of the host this one passes on. */
    const passed = placeholderSlotOf(value)
    if (passed !== undefined) {
      const given = hostSlots?.[passed]
      if (given !== undefined) out[name] = given
      continue
    }
    if (!isSlotNode(value)) {
      out[name] = value
      continue
    }
    /** Scoped slot node, absent when it was an omitted optional fragment slot. */
    const expanded = instantiateFragmentNode(
      project,
      value,
      prefix,
      hostSlots,
      activeStack,
      recursiveRefs,
      hostProps
    )
    if (expanded !== undefined) out[name] = expanded
  }
  return out
}

/** Expands fragment usages inside the node-valued slots of a part node of a page tree. */
function expandPartSlots(
  project: IProject,
  partSlots: Readonly<Record<string, IPageNode | IPartSlotOverride>>,
  activeStack: ReadonlySet<string>,
  recursiveRefs: IRecursiveRefs
): Record<string, IPageNode | IPartSlotOverride> {
  /** Expanded slot map. */
  const out: Record<string, IPageNode | IPartSlotOverride> = {}
  for (const [name, value] of Object.entries(partSlots)) {
    out[name] = isSlotNode(value)
      ? expandPageTree(project, value, activeStack, recursiveRefs)
      : value
  }
  return out
}

/** Returns the host props that no `$prop` reference under `root` consumes. */
function unconsumedHostProps(
  root: IPageNode,
  hostProps: Readonly<Record<string, unknown>> | undefined
): Readonly<Record<string, unknown>> | undefined {
  if (hostProps === undefined) return undefined
  /** Prop names references consume. */
  const consumed = new Set<string>()
  collectPropRefNames(root, consumed)
  if (consumed.size === 0) return hostProps
  /** Remaining host props. */
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(hostProps)) if (!consumed.has(key)) out[key] = value
  return out
}

/** Expands a node declaring `node.fragment` into its resolved root subtree (or marks recursion). */
function expandFragmentUsage(
  project: IProject,
  host: IPageNode,
  activeStack: ReadonlySet<string>,
  recursiveRefs: IRecursiveRefs
): IPageNode {
  if (host.fragment === undefined) return host
  const frag = resolveFragmentUnit(project, host.fragment)
  if (frag === undefined) return host
  // A recursive fragment is always rendered through its `Fragment_<id>` wrapper, so every level
  // (the first included) shares one expansion that carries the host's slots.
  if (activeStack.has(frag.id) || frag.definition.recursive === true) {
    if (!recursiveRefs.has(frag.id)) recursiveRefs.set(frag.id, host.slots)
    return { ...host, part: '' }
  }
  /** Active expansion stack including `frag.id` to detect recursive self-invocation cleanly. */
  const nextStack = new Set(activeStack)
  nextStack.add(frag.id)
  /** Merged slots: caller's `host.slots` plus default children if `default` slot exists. */
  const mergedSlots = host.slots
  /** Instantiated root node of the fragment with host props merged on top. */
  const rootExpanded = instantiateFragmentNode(
    project,
    frag.definition.root,
    host.id,
    mergedSlots,
    nextStack,
    recursiveRefs,
    host.props ?? {}
  )
  if (rootExpanded === undefined) return host
  /** Host props that no reference inside the fragment consumes; they still merge onto the root. */
  const rootHostProps = unconsumedHostProps(frag.definition.root, host.props)
  return {
    ...rootExpanded,
    id: host.id,
    ...(rootHostProps === undefined && rootExpanded.props === undefined
      ? {}
      : { props: { ...rootExpanded.props, ...rootHostProps } }),
    ...(host.bind === undefined ? {} : { bind: { ...rootExpanded.bind, ...host.bind } }),
    ...(host.on === undefined ? {} : { on: { ...rootExpanded.on, ...host.on } }),
    ...(host.when === undefined ? {} : { when: host.when }),
    ...(host.className === undefined
      ? {}
      : {
          className:
            rootExpanded.className !== undefined && rootExpanded.className !== host.className
              ? `${rootExpanded.className} ${host.className}`
              : host.className
        }),
    ...(host.style === undefined ? {} : { style: { ...rootExpanded.style, ...host.style } }),
    ...(host.tabIndex === undefined ? {} : { tabIndex: host.tabIndex }),
    ...(host.attrs === undefined ? {} : { attrs: { ...rootExpanded.attrs, ...host.attrs } }),
    ...(host.data === undefined ? {} : { data: { ...rootExpanded.data, ...host.data } }),
    ...(host.aria === undefined ? {} : { aria: { ...rootExpanded.aria, ...host.aria } })
  }
}

/**
 * Expands all `fragment` usages and named `slots` across a page node tree before codegen. Also
 * collects any recursive fragment ids encountered so `page.ts` can emit depth-safe recursive
 * wrappers.
 */
export function expandPageTree(
  project: IProject,
  node: IPageNode,
  activeStack: ReadonlySet<string> = new Set(),
  recursiveRefs: IRecursiveRefs = new Map()
): IPageNode {
  if (node.fragment !== undefined) {
    return expandFragmentUsage(project, node, activeStack, recursiveRefs)
  }
  /** Part slots with fragment usages expanded. */
  const nextSlots =
    node.slots === undefined
      ? undefined
      : expandPartSlots(project, node.slots, activeStack, recursiveRefs)
  if (node.children === undefined || node.children.length === 0)
    return nextSlots === undefined ? node : { ...node, slots: nextSlots }
  /** Recursively expanded children list. */
  const nextChildren: IPageNode[] = []
  for (const child of node.children) {
    nextChildren.push(expandPageTree(project, child, activeStack, recursiveRefs))
  }
  return {
    ...node,
    children: nextChildren,
    ...(nextSlots === undefined ? {} : { slots: nextSlots })
  }
}

/**
 * Emits a depth-safe recursive fragment wrapper `Fragment_<id>` for a fragment that invokes itself
 * (e.g. `shadcn:tree`), halting cleanly at `maxDepth` without infinite render loops.
 */
export function emitRecursiveFragmentWrapper(
  fragmentId: string,
  rootNodeId: string,
  maxDepth = DEFAULT_FRAGMENT_MAX_DEPTH
): string {
  /** Safe identifier for the recursive fragment component. */
  const fid = ident(fragmentId)
  return [
    `/** Depth-safe memoized recursive fragment "${fragmentId}" (maxDepth=${maxDepth}). */`,
    `const Fragment_${fid} = memo(function Fragment_${fid}(props: { readonly depth?: number; readonly item?: any; readonly itemIndex?: number }) {`,
    `  const depth = props.depth ?? 0`,
    `  if (depth >= ${maxDepth}) return null`,
    `  return <FragmentDepthContext.Provider value={depth}><Node_${ident(rootNodeId)} item={props.item} itemIndex={props.itemIndex ?? 0} /></FragmentDepthContext.Provider>`,
    '})'
  ].join('\n')
}

/**
 * Expands the root of recursive fragment `frag` once, as the body of its `Fragment_<id>` wrapper,
 * with the host's slots substituted.
 */
export function expandRecursiveRoot(
  project: IProject,
  frag: IFragmentUnit,
  wrapperRootId: string,
  hostSlots: IHostSlots,
  recursiveRefs: IRecursiveRefs
): IPageNode | undefined {
  /** Expanded body; nested self-references stay recursive refs because `frag.id` is on the stack. */
  const body = instantiateFragmentNode(
    project,
    frag.definition.root,
    wrapperRootId,
    hostSlots,
    new Set([frag.id]),
    recursiveRefs
  )
  return body === undefined ? undefined : { ...body, id: wrapperRootId }
}
