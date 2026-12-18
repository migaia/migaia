/**
 * The accessibility section is composed in `pages/editor.json` from shadcn parts. The selection
 * depth view gives one aria-label row for the selected node with the text the inputs show: the
 * typed draft until it is written, else the catalog or literal text. Typing keeps the draft in
 * `ui.ariaTextDraft`; leaving the English input writes both texts through `patch-node`, and the
 * write marks that draft committed. The view also names the node's implicit role, or "none".
 */
import { describe, expect, it } from 'vitest'
import { computeSelectionDepth } from '../metadata/derives/selection-depth.ts'
import { markDraftCommitted } from '../metadata/helpers/step-edit-ui.ts'
import { initial as uiInitial } from '../metadata/stores/ui.ts'
import type { IPage, IState } from '../metadata/types.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Loose metadata node shape read from page JSON. */
type IPageNode = {
  readonly id?: string
  readonly part?: string
  readonly props?: Readonly<Record<string, unknown>>
  readonly bind?: Readonly<Record<string, unknown>>
  readonly template?: { readonly rows?: unknown }
  readonly on?: Readonly<Record<string, unknown>>
  readonly children?: readonly IPageNode[]
}

/** Returns the node with `id` below `node`, or undefined. */
function findNode(node: unknown, id: string): IPageNode | undefined {
  if (Array.isArray(node)) {
    for (const entry of node) {
      /** Match inside this array entry. */
      const hit = findNode(entry, id)
      if (hit !== undefined) return hit
    }
    return undefined
  }
  if (node === null || typeof node !== 'object') return undefined
  if ((node as IPageNode).id === id) return node as IPageNode
  for (const value of Object.values(node)) {
    /** Match inside this field. */
    const hit = findNode(value, id)
    if (hit !== undefined) return hit
  }
  return undefined
}

/** The editor page node tree. */
const EDITOR_PAGE: unknown = JSON.parse(
  readComposed(new URL('../metadata/pages/editor.json', import.meta.url))
)

/** Page whose root carries a literal aria-label. */
const PAGE = {
  id: 'orders',
  root: { id: 'reload', part: 'x:box', aria: { label: 'Reload' } }
} as unknown as IPage

/** Project with the part of the root and no catalog. */
const STATE = {
  units: [{ kind: 'part', id: 'x:box', config: { kind: 'part' } }]
} as unknown as IState

/** Selection depth view with `selected` picked and `draft` typed. */
function depth(selected: string | undefined, draft = uiInitial.ariaTextDraft) {
  return computeSelectionDepth({
    draft: { page: PAGE, selected },
    project: { state: STATE },
    ui: { locale: 'en', ariaTextDraft: draft }
  })
}

describe('accessibility view', () => {
  it('gives the selected node one aria-label row showing its text', () => {
    expect(depth('reload').ariaRows).toEqual([
      {
        nodeId: 'reload',
        zhValue: 'Reload',
        enValue: 'Reload',
        textChanged: false,
        textKey: '',
        hasRef: false,
        refText: ''
      }
    ])
    expect(depth(undefined).ariaRows).toEqual([])
  })

  it('shows the typed draft and flags it changed until written', () => {
    /** Draft of the English text. */
    const typed = { nodeId: 'reload', name: 'label', zh: 'Reload', en: 'Refresh', committed: false }
    expect(depth('reload', typed).ariaRows[0]).toMatchObject({
      enValue: 'Refresh',
      textChanged: true
    })
    expect(depth('reload', { ...typed, nodeId: 'other' }).ariaRows[0]?.textChanged).toBe(false)
  })

  it('names the implicit role, or none', () => {
    /** View of the root. */
    const shown = depth('reload')
    expect(shown.derivedRoleText).toBe(shown.derivedRole === '' ? 'None' : shown.derivedRole)
  })

  it('marks the aria draft committed after the write, leaving the prop draft alone', () => {
    /** Ui with typed aria and prop drafts of the same name. */
    const ui = {
      ...uiInitial,
      ariaTextDraft: { nodeId: 'reload', name: 'label', zh: 'a', en: 'b', committed: false },
      propTextDraft: { nodeId: 'reload', name: 'label', zh: 'a', en: 'b', committed: false }
    }
    /** Ui after the aria write. */
    const next = markDraftCommitted(ui, 'reload', {
      op: 'i18n-text',
      kind: 'aria',
      name: 'label',
      zh: 'a',
      en: 'b'
    } as never)
    expect([next.ariaTextDraft.committed, next.propTextDraft.committed]).toEqual([true, false])
  })
})

describe('accessibility composition', () => {
  it('composes the aria-label inputs over the view row and writes on blur', () => {
    /** Accessibility editor node. */
    const editor = findNode(EDITOR_PAGE, 'a11y-editor')
    expect(editor?.part).toBe('shadcn:stack')
    expect(findNode(editor, 'a11y-label-rows')?.template?.rows).toEqual({
      derive: 'selection-depth',
      select: 'ariaRows'
    })
    /** Read-only binding of both inputs. */
    const readOnly = { derive: 'toolbar-view', select: 'readOnly' }
    expect(findNode(editor, 'a11y-label-zh-input')).toMatchObject({
      props: { testId: 'aria-label-zh', value: { $item: 'zhValue' } },
      bind: { disabled: readOnly, readOnly },
      on: { change: { steps: [{ set: { store: 'ui', select: 'ariaTextDraft' } }] } }
    })
    expect(findNode(editor, 'a11y-label-en-input')).toMatchObject({
      props: { testId: 'aria-label-en' },
      bind: { disabled: readOnly, readOnly },
      on: {
        blur: {
          steps: [
            {
              when: { $item: 'textChanged' },
              effect: 'patch-node',
              args: { op: 'i18n-text', kind: 'aria', name: 'label', draft: true }
            }
          ]
        }
      }
    })
    expect(findNode(editor, 'a11y-role')?.props).toMatchObject({ testId: 'derived-aria-info' })
  })
})
