/**
 * Generation-time ARIA IDREF checker (`framework/check-aria.ts`): Implements rule
 * `aria.idref-exists` (`HostErrorCode.ARIA_IDREF_MISSING`), verifying that every literal
 * `aria.labelledby` / `aria.describedby` / `aria.controls` and `behavior.labelledBy` /
 * `behavior.describedBy` / `behavior.controls` references a node `id` (or `props.id`) existing on
 * the same page.
 */
import { childNodesOf } from './page-tree.ts'
import type { IFinding } from './check.ts'
import { HostErrorCode } from './error-code.ts'
import type { IPage, IPageNode } from './scan.ts'

/** Compile-time fixed list of `node.aria` keys that accept space-separated IDREF lists. */
const ARIA_IDREF_KEYS = ['labelledby', 'describedby', 'controls'] as const

/** Compile-time fixed list of `node.behavior` fields that accept space-separated IDREF lists. */
const BEHAVIOR_IDREF_KEYS = ['labelledBy', 'describedBy', 'controls'] as const

/** Collects every valid target ID (`node.id` and literal `node.props.id`) on a page in O(N). */
function collectPageIds(node: IPageNode, out: Set<string>): void {
  out.add(node.id)
  /** Optional explicit DOM `id` literal declared in `node.props`. */
  const propId = node.props?.id
  if (typeof propId === 'string' && propId.length > 0) out.add(propId)
  for (const child of childNodesOf(node)) collectPageIds(child, out)
}

/** Checks one space-separated literal IDREF attribute value against `pageIds`. */
function checkIdRefValue(
  page: IPage,
  nodeId: string,
  attrLabel: string,
  value: unknown,
  pageIds: ReadonlySet<string>,
  findings: IFinding[]
): void {
  if (typeof value !== 'string') return
  /** Individual whitespace-separated IDREF tokens. */
  const tokens = value.trim().split(/\s+/)
  for (const refId of tokens) {
    if (refId.length === 0 || pageIds.has(refId)) continue
    findings.push({
      level: 'error',
      path: page.path,
      message: `[${HostErrorCode.ARIA_IDREF_MISSING}] aria.idref-exists: node "${nodeId}" ${attrLabel} references missing id "${refId}" on page "${page.id}"`
    })
  }
}

/** Walks one page node subtree validating literal ARIA & behavior IDREF references. */
function walkNodeAriaIdRefs(
  page: IPage,
  node: IPageNode,
  pageIds: ReadonlySet<string>,
  findings: IFinding[]
): void {
  if (node.aria !== undefined) {
    for (const key of ARIA_IDREF_KEYS) {
      if (key in node.aria) {
        checkIdRefValue(page, node.id, `aria.${key}`, node.aria[key], pageIds, findings)
      }
    }
  }
  if (node.behavior !== undefined) {
    for (const key of BEHAVIOR_IDREF_KEYS) {
      /** Literal IDREF value on `node.behavior`. */
      const val = node.behavior[key]
      if (val !== undefined) {
        checkIdRefValue(page, node.id, `behavior.${key}`, val, pageIds, findings)
      }
    }
  }
  for (const child of childNodesOf(node)) walkNodeAriaIdRefs(page, child, pageIds, findings)
}

/** Validates `aria.idref-exists` across all nodes of `page` in O(N). */
export function checkPageAriaIdRefs(page: IPage, findings: IFinding[]): void {
  /** Set of all valid node IDs and literal `props.id` values on `page`. */
  const pageIds = new Set<string>()
  collectPageIds(page.root, pageIds)
  walkNodeAriaIdRefs(page, page.root, pageIds, findings)
}
