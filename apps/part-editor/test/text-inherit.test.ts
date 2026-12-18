/**
 * Text placed inside a styled `ts-` container of `pages/editor.json` (a tag, a button, a card foot)
 * takes that container's size and colour: a `shadcn:text` there that carries only weight or
 * overflow classes uses `variant: 'inherit'`.
 */
import { describe, expect, it } from 'vitest'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Loose metadata node shape read from page JSON. */
type IPageNode = {
  readonly id?: string
  readonly part?: string
  readonly className?: string
  readonly props?: Readonly<Record<string, unknown>>
}

/** Classes that change weight or overflow only, so the container still sets size and colour. */
const MODIFIER_CLASSES = new Set(['', 'font-bold', 'font-medium', 'truncate'])

/** Theme containers that set font size or colour for the text they hold. */
const TYPESET_CONTAINERS = new Set([
  'ts-alert',
  'ts-btn',
  'ts-card-foot',
  'ts-preset',
  'ts-search',
  'ts-table',
  'ts-tag',
  'ts-toast'
])

/**
 * Collects into `out` the ids of `shadcn:text` nodes below `node` whose nearest `ts-` ancestor sets
 * type (`container`) and which carry only modifier classes and no size, yet keep the default text
 * variant.
 */
function collectForcedText(node: unknown, container: string | undefined, out: string[]): void {
  if (Array.isArray(node)) {
    for (const item of node) collectForcedText(item, container, out)
    return
  }
  if (node === null || typeof node !== 'object') return
  /** Node read as page metadata. */
  const page = node as IPageNode
  /** Class tokens of this node. */
  const classes = (typeof page.className === 'string' ? page.className : '').split(' ')
  if (
    page.part === 'shadcn:text' &&
    container !== undefined &&
    TYPESET_CONTAINERS.has(container) &&
    classes.every((cls) => MODIFIER_CLASSES.has(cls)) &&
    page.props?.size === undefined &&
    page.props?.variant !== 'inherit'
  ) {
    out.push(String(page.id))
  }
  /** First `ts-` class of this node, which becomes the nearest container of its children. */
  const own = page.part === undefined ? undefined : classes.find((cls) => cls.startsWith('ts-'))
  for (const value of Object.values(node)) collectForcedText(value, own ?? container, out)
}

describe('text inside styled containers', () => {
  it('takes the container type when it carries only modifier classes', () => {
    /** Texts that would force their own size and colour. */
    const offenders: string[] = []
    collectForcedText(
      JSON.parse(readComposed(new URL('../metadata/pages/editor.json', import.meta.url))),
      undefined,
      offenders
    )
    expect(offenders).toEqual([])
  })
})
