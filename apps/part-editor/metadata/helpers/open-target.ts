/** What the editor shows first: the item its address names, or the project's landing page. */
import { defineHelper, editorTarget } from '@migaia/part-host'
import type { IPage, IState } from '../types.ts'
import { pathTo } from './canvas-path.ts'
import { unitConfigTarget } from './unit-kinds.ts'

/** Query parameter of the editor address that names the item to open. */
const OPEN_PARAM = 'open'

/** First view of a project. */
export type IOpenView = {
  readonly page: IPage | undefined
  readonly selected: string | undefined
  readonly fragmentId?: string
  readonly ui: Readonly<Record<string, unknown>>
  /** True when the address names an item the project does not have. */
  readonly missing: boolean
}

/** Address of the item to open, from the page address; empty when it names none. */
export function readOpenAddress(): string {
  return typeof location === 'undefined'
    ? ''
    : (new URLSearchParams(location.search).get(OPEN_PARAM) ?? '')
}

/** Node selected when `page` opens without a named one: its first block, or its root. */
function firstNode(page: IPage | undefined): string | undefined {
  return page?.root.children?.[0]?.id ?? page?.root.id
}

/** View of page `pageId` with `nodeId` selected; `landing` when the project has no such page. */
function pageView(
  state: IState,
  landing: IPage | undefined,
  pageId: string,
  nodeId: string | undefined
): IOpenView {
  /** Named page. */
  const page = state.pages.find((candidate) => candidate.id === pageId)
  if (page === undefined)
    return { page: landing, selected: firstNode(landing), ui: {}, missing: true }
  /** Whether the named node is on the page; true when none is named. */
  const found = nodeId === undefined || pathTo(page.root, nodeId).length > 0
  return {
    page,
    selected: nodeId !== undefined && found ? nodeId : firstNode(page),
    ui: { tab: 'inspect' },
    missing: !found
  }
}

/** First view of `state` for `address`, with `landing` as the page when it names none. */
export function openView(state: IState, landing: IPage | undefined, address: string): IOpenView {
  /** Landing page with nothing else opened. */
  const start: IOpenView = { page: landing, selected: firstNode(landing), ui: {}, missing: false }
  /** Place the address names. */
  const target = editorTarget(address)
  if (target === undefined) return start
  if (target.kind === 'page') return pageView(state, landing, target.pageId, target.nodeId)
  if (target.kind === 'fragment') {
    /** Whether the project owns the fragment; a library one cannot be edited. */
    const owned = (state.fragments ?? []).some(
      (fragment) => fragment.id === target.fragmentId && fragment.origin === 'project'
    )
    return owned
      ? { ...start, fragmentId: target.fragmentId, ui: { tab: 'fragment' } }
      : { ...start, missing: true }
  }
  return state.units.some((unit) => unit.kind === target.unitKind && unit.id === target.unitId)
    ? { ...start, ui: { tab: 'data', ...unitConfigTarget(target.unitKind, target.unitId) } }
    : { ...start, missing: true }
}

export default defineHelper({})
