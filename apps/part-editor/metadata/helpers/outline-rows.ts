/**
 * Page outline order: the page tree walked once, depth first, into node entries and slot entries.
 * Under each node come the slots its part declares (each followed by the node placed in it), then
 * its column template roots, then its children other than layout slot children.
 */
import { defineHelper } from '@migaia/part-host'
import { isSlotChild } from '@migaia/part-plugin-studio'
import type { IColumn, INode } from '../types.ts'
import { lookupPart, type IPartLookup } from './tree.ts'

/** One outline entry, with its depth below the root. */
export type IOutlineEntry =
  | {
      readonly kind: 'node'
      readonly node: INode
      readonly depth: number
      /** True for a column template root, which the outline badges. */
      readonly template: boolean
      /** Position among the parent's children and their count; -1 and 0 outside a child list. */
      readonly index: number
      readonly count: number
    }
  | { readonly kind: 'slot'; readonly owner: INode; readonly name: string; readonly depth: number }

/** Slots the part of `node` declares. */
export function declaredSlots(node: INode, lookup: IPartLookup): readonly string[] {
  /** Part config of the node. */
  const config = lookupPart(lookup, node.part)?.config as
    | { readonly slots?: readonly string[] }
    | undefined
  return config?.slots ?? []
}

/** Entries placed under `node`, in outline order. */
function childEntries(node: INode, depth: number, lookup: IPartLookup): IOutlineEntry[] {
  /** Entries in outline order. */
  const entries: IOutlineEntry[] = []
  for (const name of declaredSlots(node, lookup)) {
    entries.push({ kind: 'slot', owner: node, name, depth: depth + 1 })
  }
  /** Column definitions of a table node. */
  const columns = Array.isArray(node.props?.columns) ? (node.props.columns as IColumn[]) : []
  for (const column of columns) {
    if (column.template === undefined) continue
    entries.push({
      kind: 'node',
      node: column.template,
      depth: depth + 1,
      template: true,
      index: -1,
      count: 0
    })
  }
  /** Children of the node, layout slot children included, for sibling positions. */
  const children = node.children ?? []
  for (let index = 0; index < children.length; index += 1) {
    /** Child at `index`. */
    const child = children[index]!
    if (isSlotChild(child)) continue
    entries.push({
      kind: 'node',
      node: child,
      depth: depth + 1,
      template: false,
      index,
      count: children.length
    })
  }
  return entries
}

/** Entry of the node placed in the slot of `entry`, if any. */
function slotNodeEntry(entry: IOutlineEntry & { readonly kind: 'slot' }): IOutlineEntry[] {
  /** Node placed in the slot. */
  const node = entry.owner.slots?.[entry.name]
  if (node === undefined || typeof node.id !== 'string') return []
  return [{ kind: 'node', node, depth: entry.depth + 1, template: false, index: -1, count: 0 }]
}

/** Every outline entry below and including `root`, in outline order; linear in the tree size. */
export function outlineEntries(root: INode, lookup: IPartLookup): IOutlineEntry[] {
  /** Entries in outline order. */
  const out: IOutlineEntry[] = []
  /** Entries still to visit, the next one last. */
  const stack: IOutlineEntry[] = [
    { kind: 'node', node: root, depth: 0, template: false, index: -1, count: 0 }
  ]
  while (stack.length > 0) {
    /** Entry visited now. */
    const entry = stack.pop()!
    out.push(entry)
    /** Entries directly under it. */
    const next =
      entry.kind === 'slot' ? slotNodeEntry(entry) : childEntries(entry.node, entry.depth, lookup)
    for (let i = next.length - 1; i >= 0; i -= 1) stack.push(next[i]!)
  }
  return out
}

export default defineHelper({})
