/**
 * Which place of the editor shows an address, shared by the editor and the pages that link to it.
 * It runs in the browser, so it splits the address itself: `parseAddress` brings the host's whole
 * error text table along.
 */

/** Unit kinds the editor's unit config editor edits, in picker order. */
export const EDITABLE_UNIT_KINDS = [
  'store',
  'derive',
  'resource',
  'effect',
  'errors',
  'context',
  'model',
  'hook',
  'layout',
  'flow',
  'messages',
  'style',
  'rules'
] as const

/** Place of the editor an address opens. */
export type IEditorTarget =
  | { readonly kind: 'page'; readonly pageId: string; readonly nodeId?: string }
  | { readonly kind: 'fragment'; readonly fragmentId: string }
  | { readonly kind: 'unit'; readonly unitKind: string; readonly unitId: string }

/** Page id prefix under which the graph lists the nodes inside a fragment. */
const FRAGMENT_OWNER = 'fragment:'

/** True for the id of a library item (`shadcn:button`); it belongs to its package, not the project. */
function isLibraryId(id: string): boolean {
  return id.includes(':')
}

/** Fragment place for `fragmentId`; none for a library fragment. */
function fragmentTarget(fragmentId: string): IEditorTarget | undefined {
  return isLibraryId(fragmentId) ? undefined : { kind: 'fragment', fragmentId }
}

/** Place for node `<owner>/<nodeId>`: its page with the node selected, or the fragment it is in. */
function nodeTarget(id: string): IEditorTarget | undefined {
  /** End of the owner id. */
  const slash = id.indexOf('/')
  if (slash <= 0 || slash === id.length - 1) return undefined
  /** Page id, or `fragment:<id>`. */
  const owner = id.slice(0, slash)
  return owner.startsWith(FRAGMENT_OWNER)
    ? fragmentTarget(owner.slice(FRAGMENT_OWNER.length))
    : { kind: 'page', pageId: owner, nodeId: id.slice(slash + 1) }
}

/**
 * Place of the editor that shows `address`; undefined when the editor has none for it: library
 * items, kinds it does not edit, and text that is not an address.
 */
export function editorTarget(address: string): IEditorTarget | undefined {
  /** Address without the `#` part inside the item, which is not needed to open it. */
  const [base = ''] = address.split('#', 1)
  /** End of the kind. */
  const colon = base.indexOf(':')
  /** Kind before the first colon, and the id after it. */
  const [kind, id] = [base.slice(0, Math.max(colon, 0)), base.slice(colon + 1)]
  if (id === '') return undefined
  if (kind === 'fragment') return fragmentTarget(id)
  if (kind === 'node') return nodeTarget(id)
  if (isLibraryId(id)) return undefined
  if (kind === 'page') return { kind: 'page', pageId: id }
  return (EDITABLE_UNIT_KINDS as readonly string[]).includes(kind)
    ? { kind: 'unit', unitKind: kind, unitId: id }
    : undefined
}
