/**
 * A part dropped on the canvas starts with its declared defaults and the first text of its first
 * example (in the UI locale), so it shows content. It does not inherit the rest of the example:
 * further texts (a tooltip title), test ids, classes, icons, sizes, heading levels, sample rows or
 * currency are preview material, never page metadata. A container starts without a children list.
 */
import { describe, expect, it } from 'vitest'
import { applyInsertNode } from '../src/helpers/draft-ops.ts'
import { locate } from '../src/helpers/tree.ts'
import type { IPage, IUnit } from '../src/helpers/types.ts'

/** Empty page the parts are dropped into. */
const PAGE = {
  id: 'home',
  route: '/',
  root: { id: 'home-root', part: 'shadcn:stack', children: [] }
} as unknown as IPage

/** Props of the node created by dropping `part` into the page root in `locale`. */
function droppedProps(part: IUnit, locale = 'zh'): unknown {
  const inserted = applyInsertNode(PAGE, part, 'home-root', undefined, locale)
  return locate(inserted!.page.root, inserted!.newId)?.node.props
}

describe('props of a dropped part', () => {
  it('keeps the example text and drops its styling, ids and icons', () => {
    expect(
      droppedProps({
        kind: 'part',
        id: 'shadcn:heading',
        path: 'parts/heading/index.tsx',
        config: {
          props: {
            text: 'string',
            level: { type: 'string', options: ['1', '2'] },
            className: 'string',
            testId: 'string'
          },
          editor: {
            examples: [
              {
                text: { zh: '订单', en: 'Orders' },
                level: '1',
                className: 'text-2xl',
                testId: 'shadcn-heading'
              }
            ]
          }
        }
      } as IUnit)
    ).toEqual({ text: '订单' })
    expect(
      droppedProps(
        {
          kind: 'part',
          id: 'shadcn:button',
          path: 'parts/button/index.tsx',
          config: {
            props: {
              label: 'string',
              icon: { type: 'string', options: ['undo'] },
              size: 'string',
              disabled: 'boolean',
              title: 'string'
            },
            editor: {
              examples: [
                {
                  label: { zh: '保存', en: 'Save' },
                  icon: 'undo',
                  size: 'sm',
                  disabled: false,
                  title: { zh: '保存更改', en: 'Save changes' }
                }
              ]
            }
          }
        } as IUnit,
        'en'
      )
    ).toEqual({ label: 'Save' })
  })

  it('keeps declared defaults and leaves out sample data that is not text', () => {
    expect(
      droppedProps({
        kind: 'part',
        id: 'data-table',
        path: 'parts/data-table/index.tsx',
        config: {
          props: {
            columns: 'columns',
            rows: 'array',
            currency: 'string',
            caption: { type: 'string', default: '' }
          },
          editor: {
            examples: [
              {
                columns: [{ field: 'id', header: { zh: '订单号', en: 'Order ID' } }],
                rows: [{ id: 'ORD-1001' }],
                currency: { zh: '¥', en: '$' }
              }
            ]
          }
        }
      } as IUnit)
    ).toEqual({ caption: '' })
  })

  it('adds no props and no children list for a container whose example has no text', () => {
    /** Dialog dropped into the page. */
    const inserted = applyInsertNode(
      PAGE,
      {
        kind: 'part',
        id: 'shadcn:dialog',
        path: 'parts/dialog/index.tsx',
        config: {
          container: true,
          props: { open: 'boolean', defaultOpen: 'boolean' },
          editor: { examples: [{ defaultOpen: false }] }
        }
      } as IUnit,
      'home-root',
      undefined,
      'zh'
    )
    expect(locate(inserted!.page.root, inserted!.newId)?.node).toEqual({
      id: inserted!.newId,
      part: 'shadcn:dialog'
    })
  })

  it('adds no props for a leaf whose example has no text', () => {
    expect(
      droppedProps({
        kind: 'part',
        id: 'shadcn:dialog',
        path: 'parts/dialog/index.tsx',
        config: {
          props: { open: 'boolean', defaultOpen: 'boolean' },
          editor: { examples: [{ defaultOpen: false }] }
        }
      } as IUnit)
    ).toBeUndefined()
  })
})
