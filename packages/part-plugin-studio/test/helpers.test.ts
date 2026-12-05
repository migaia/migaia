/**
 * Unit tests for extracted Studio library helpers (`tree`, `structure-ops`, `draft-ops`,
 * `canvas-geometry`, `preset-ops`) in `@migaia/part-plugin-studio`.
 */
import { describe, expect, it } from 'vitest'
import {
  applyBatchNodes,
  applyCopyNode,
  applyInsertNode,
  applyMoveNode,
  applyNodePatch,
  applyRemoveNode,
  applyWrapFragment,
  buildPartLookup,
  locate,
  lookupPart,
  renderPresetFilesClient,
  safeParseJson,
  snapWithGuides,
  DEFAULT_ECOMMERCE_PRESET,
  type IPage
} from '../src/runtime-entry.ts'

/** Minimal sample page used across structure & draft tests. */
function samplePage(): IPage {
  return {
    id: 'orders',
    root: {
      id: 'orders-root',
      part: 'box',
      children: [
        { id: 'title', part: 'heading', props: { text: 'Orders' } },
        { id: 'cta', part: 'button', props: { label: 'Refresh' } }
      ]
    }
  }
}

describe('@migaia/part-plugin-studio extracted editor helpers', () => {
  it('supports tree lookup, node patching, insertion, removal, and structure ops', () => {
    const page = samplePage()
    const lookup = buildPartLookup([
      { kind: 'part', id: 'shadcn:button', path: 'parts/button/index.tsx', config: { props: {} } }
    ])
    expect(lookupPart(lookup, 'button')?.id).toBe('shadcn:button')
    expect(locate(page.root, 'cta')?.parent?.id).toBe('orders-root')

    const patched = applyNodePatch(page, 'cta', { op: 'prop', name: 'label', value: 'Reload' })
    expect(locate(patched!.root, 'cta')?.node.props?.label).toBe('Reload')

    const moved = applyMoveNode(page, 'cta', -1)
    expect(moved?.root.children?.[0]?.id).toBe('cta')

    const copied = applyCopyNode(page, 'cta')
    expect(copied?.page.root.children?.length).toBe(3)

    const wrapped = applyWrapFragment(page, 'cta')
    expect(wrapped?.page.root.children?.[1]?.id).toBe(wrapped?.wrapperId)

    const inserted = applyInsertNode(
      page,
      { kind: 'part', id: 'shadcn:badge', path: 'parts/badge/index.tsx', config: { props: {} } },
      'orders-root'
    )
    expect(inserted?.page.root.children?.length).toBe(3)

    const localizedZh = applyInsertNode(
      page,
      {
        kind: 'part',
        id: 'shadcn:button',
        path: 'parts/button/index.tsx',
        config: {
          props: { label: 'string', variant: 'string' },
          editor: {
            examples: [
              { label: { zh: '保存', en: 'Save' }, variant: 'default', children: 'ignored' }
            ]
          }
        }
      },
      'orders-root',
      undefined,
      'zh'
    )
    const zhNode = locate(localizedZh!.page.root, localizedZh!.newId)?.node
    expect(zhNode?.props).toEqual({ label: '保存', variant: 'default' })

    const localizedEn = applyInsertNode(
      page,
      {
        kind: 'part',
        id: 'shadcn:button',
        path: 'parts/button/index.tsx',
        config: {
          props: { label: 'string', variant: { type: 'string', default: 'outline' } },
          editor: {
            examples: [{ label: { zh: '保存', en: 'Save' }, variant: 'default' }]
          }
        }
      },
      'orders-root',
      undefined,
      'en'
    )
    const enNode = locate(localizedEn!.page.root, localizedEn!.newId)?.node
    expect(enNode?.props).toEqual({ label: 'Save', variant: 'outline' })

    const removed = applyRemoveNode(page, 'cta')
    expect(removed?.page.root.children?.length).toBe(1)

    const batch = applyBatchNodes(page, ['title', 'cta'], 'delete')
    expect(batch?.page.root.children?.length).toBe(0)
  })

  it('snaps coordinates with sibling guides and renders deterministic preset files', () => {
    const snapped = snapWithGuides(
      18,
      25,
      100,
      40,
      [{ left: 16, top: 24, width: 100, height: 40 }],
      false
    )
    expect(snapped.x).toBe(16)
    expect(snapped.y).toBe(24)
    expect(snapped.guides.length).toBeGreaterThanOrEqual(2)

    expect(safeParseJson('{"a":1}').ok).toBe(true)
    expect(safeParseJson('{bad').ok).toBe(false)

    const files = renderPresetFilesClient(DEFAULT_ECOMMERCE_PRESET)
    expect(files.length).toBe(10)
    expect(files.some((f) => f.path === 'part.config.ts')).toBe(true)
  })
})

describe('free placement style patch', () => {
  /** Page whose card sits in a free container. */
  const page = {
    id: 'home',
    root: { id: 'root', part: 'shadcn:stack', children: [{ id: 'card', part: 'shadcn:card' }] }
  } as unknown as Parameters<typeof applyNodePatch>[0]

  it('stores a typed free axis as a number and clears it when emptied', () => {
    /** Page after typing 120 into the x field. */
    const typed = applyNodePatch(page, 'card', { op: 'style', name: 'x', value: '120' })
    expect(typed?.root.children?.[0]?.style).toEqual({ x: 120 })
    /** Page after clearing the field. */
    const cleared = applyNodePatch(typed!, 'card', { op: 'style', name: 'x', value: '' })
    expect(cleared?.root.children?.[0]?.style).toBeUndefined()
  })

  it('keeps other style values as written', () => {
    expect(
      applyNodePatch(page, 'card', { op: 'style', name: 'opacity', value: '0.5' })?.root
        .children?.[0]?.style
    ).toEqual({ opacity: '0.5' })
  })
})
