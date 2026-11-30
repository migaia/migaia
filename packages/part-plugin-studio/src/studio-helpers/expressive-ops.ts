/**
 * Pure, deterministic, O(N) studio expressiveness operations for Responsive layers (§1.1), Visual
 * Flex/Grid layout (§1.2), Node States/Variants (§1.10), Page Settings (§1.7), Model-driven Forms &
 * Table Columns (§1.4–1.5), Named Slots (§1.9), VS Code deep links (§1.8), and the 16-step event
 * chain palette.
 */
import type {
  INodeResponsiveSpec,
  INodeStateSpec,
  IPageNode,
  NodeStateName
} from '@migaia/part-host'

/** All 16 event-chain step kinds exposed in the Studio Interactions editor. */
export const EVENT_CHAIN_STEP_PALETTE = [
  { kind: 'effect', label: 'Run Effect', description: 'Invoke a declared metadata effect' },
  { kind: 'set', label: 'Set Store', description: 'Write a value to a store field' },
  { kind: 'navigate', label: 'Navigate', description: 'Transition to another app route' },
  { kind: 'openDialog', label: 'Open Overlay', description: 'Open a dialog, sheet, or drawer' },
  { kind: 'closeDialog', label: 'Close Overlay', description: 'Dismiss the active overlay' },
  { kind: 'toast', label: 'Show Toast', description: 'Display a status toast notification' },
  { kind: 'confirm', label: 'Confirm', description: 'Prompt user confirmation before continuing' },
  { kind: 'emit', label: 'Emit Event', description: 'Broadcast a custom event upward' },
  { kind: 'copy', label: 'Copy Text', description: 'Copy a value to the system clipboard' },
  { kind: 'download', label: 'Download', description: 'Trigger a file or asset download' },
  { kind: 'focus', label: 'Focus Node', description: 'Move keyboard focus to a target node' },
  { kind: 'scroll', label: 'Scroll Into View', description: 'Scroll the viewport to a node' },
  { kind: 'locale', label: 'Set Locale', description: 'Switch active UI language (zh/en)' },
  { kind: 'theme', label: 'Set Theme', description: 'Switch dark/light/system theme mode' },
  { kind: 'delay', label: 'Delay', description: 'Pause chain execution for N ms' },
  { kind: 'log', label: 'Log Telemetry', description: 'Record a structured debug trace entry' }
] as const

/** Page-level settings patch for §1.7 (route/params, guard, head, layout, stores, onMount). */
export type IPageSettingsPatch = {
  readonly route?: string
  readonly title?: string
  readonly description?: string
  readonly guard?: string
  readonly layout?: string
  readonly stores?: readonly string[]
  readonly onMount?: string
}

/** Minimal model field schema used by Model Form & Table Column generators. */
export type IModelFieldSpec = {
  readonly name: string
  readonly type: 'string' | 'number' | 'boolean' | 'enum' | 'date'
  readonly label?: string
  readonly required?: boolean
  readonly options?: readonly string[]
}

/** Page document shape with optional expressiveness metadata. */
export type IExpressivePage = {
  readonly id: string
  readonly route?: string
  readonly title?: string
  readonly head?: Readonly<Record<string, string>>
  readonly guard?: string
  readonly layout?: string
  readonly stores?: readonly string[]
  readonly onMount?: string
  readonly root: IPageNode
}

/** Rewrites one node in `root` iteratively/recursively in O(N), returning a new node tree. */
function mapNode(
  node: IPageNode,
  targetId: string,
  transform: (target: IPageNode) => IPageNode
): IPageNode {
  if (node.id === targetId) return transform(node)
  if (!node.children || node.children.length === 0) return node
  let changed = false
  const nextChildren = node.children.map((child) => {
    const updated = mapNode(child, targetId, transform)
    if (updated !== child) changed = true
    return updated
  })
  return changed ? { ...node, children: nextChildren } : node
}

/** Applies a responsive breakpoint layer patch (`desktop` / `tablet` / `mobile`) to `nodeId`. */
export function applyResponsivePatch(
  page: IExpressivePage,
  nodeId: string,
  breakpoint: string,
  spec: INodeResponsiveSpec
): IExpressivePage {
  return {
    ...page,
    root: mapNode(page.root, nodeId, (target) => ({
      ...target,
      responsive: {
        ...target.responsive,
        [breakpoint]: {
          ...target.responsive?.[breakpoint],
          ...spec,
          layout:
            spec.layout || target.responsive?.[breakpoint]?.layout
              ? { ...target.responsive?.[breakpoint]?.layout, ...spec.layout }
              : undefined,
          style:
            spec.style || target.responsive?.[breakpoint]?.style
              ? { ...target.responsive?.[breakpoint]?.style, ...spec.style }
              : undefined
        }
      }
    }))
  }
}

/** Applies a visual state/variant patch (`hover | focus | disabled | loading | empty`) to `nodeId`. */
export function applyNodeStatePatch(
  page: IExpressivePage,
  nodeId: string,
  stateName: NodeStateName,
  spec: INodeStateSpec
): IExpressivePage {
  return {
    ...page,
    root: mapNode(page.root, nodeId, (target) => ({
      ...target,
      states: {
        ...target.states,
        [stateName]: {
          ...target.states?.[stateName],
          ...spec,
          style:
            spec.style || target.states?.[stateName]?.style
              ? { ...target.states?.[stateName]?.style, ...spec.style }
              : undefined,
          props:
            spec.props || target.states?.[stateName]?.props
              ? { ...target.states?.[stateName]?.props, ...spec.props }
              : undefined
        }
      }
    }))
  }
}

/** Inserts `child` into `parentId` (optionally tagging `slot` for named-slot placement). */
export function insertNodeIntoParent(
  page: IExpressivePage,
  parentId: string,
  child: IPageNode,
  slot?: string
): IExpressivePage {
  const placed: IPageNode = slot ? { ...child, props: { ...child.props, slot } } : child
  return {
    ...page,
    root: mapNode(page.root, parentId, (target) => ({
      ...target,
      children: [...(target.children ?? []), placed]
    }))
  }
}

/** Updates page-level settings (`route`, `title`, `head`, `guard`, `layout`, `stores`, `onMount`). */
export function applyPageSettingsPatch(
  page: IExpressivePage,
  patch: IPageSettingsPatch
): IExpressivePage {
  return {
    ...page,
    ...(patch.route !== undefined ? { route: patch.route } : {}),
    ...(patch.title !== undefined ? { title: patch.title } : {}),
    ...(patch.description !== undefined
      ? { head: { ...page.head, description: patch.description } }
      : {}),
    ...(patch.guard !== undefined ? { guard: patch.guard } : {}),
    ...(patch.layout !== undefined ? { layout: patch.layout } : {}),
    ...(patch.stores !== undefined ? { stores: [...patch.stores] } : {}),
    ...(patch.onMount !== undefined ? { onMount: patch.onMount } : {})
  }
}

/** Generates a Model-driven Form subtree (`shadcn:stack` + typed field inputs + submit button). */
export function generateModelFormNode(
  modelId: string,
  fields: readonly IModelFieldSpec[],
  submitEffect: string
): IPageNode {
  const fieldNodes: IPageNode[] = fields.map((field) => {
    const part =
      field.type === 'boolean'
        ? 'shadcn:switch'
        : field.type === 'enum'
          ? 'shadcn:select'
          : 'shadcn:input'
    return {
      id: `${modelId}-field-${field.name}`,
      part,
      props: {
        label: field.label ?? field.name,
        placeholder: field.label ?? field.name,
        required: Boolean(field.required),
        ...(field.options ? { options: field.options.map((v) => ({ value: v, label: v })) } : {})
      },
      bind: {
        value: { store: `${modelId}-form`, select: field.name }
      },
      aria: { label: field.label ?? field.name }
    }
  })
  return {
    id: `${modelId}-form-root`,
    part: 'shadcn:stack',
    props: { direction: 'column', gap: '4' },
    children: [
      ...fieldNodes,
      {
        id: `${modelId}-form-submit`,
        part: 'shadcn:button',
        props: { label: 'Save', variant: 'default' },
        on: { press: submitEffect }
      }
    ]
  }
}

/** Generates `DataTable` column definitions from model field specs. */
export function generateTableColumnsFromModel(
  fields: readonly IModelFieldSpec[]
): readonly Readonly<Record<string, unknown>>[] {
  return fields.map((field) => ({
    key: field.name,
    label: field.label ?? field.name,
    format: field.type === 'boolean' ? 'badge' : field.type === 'number' ? 'number' : 'text'
  }))
}

/** Builds a `vscode://file/...` deep link when a local folder path is linked. */
export function buildVscodeFileUrl(folderPath: string | undefined, relPath: string): string | null {
  if (!folderPath || !relPath) return null
  const cleanRoot = folderPath.replace(/\/+$/, '')
  const cleanRel = relPath.replace(/^\/+/, '')
  return `vscode://file/${cleanRoot}/${cleanRel}`
}
