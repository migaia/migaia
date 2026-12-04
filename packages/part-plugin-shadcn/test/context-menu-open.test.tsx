/**
 * `shadcn:context-menu` reports `openChange` with the new open state, so metadata can act when the
 * menu opens, such as selecting the row that was right-clicked.
 */
import { describe, expect, it } from 'vitest'
import contextMenuPart, { ShadcnContextMenu } from '../src/parts/context-menu/index.tsx'

describe('context menu open change', () => {
  it('declares a boolean openChange event next to select', () => {
    /** Part metadata as declared. */
    const meta = contextMenuPart as unknown as {
      readonly events: readonly string[]
      readonly eventPayloads: Readonly<Record<string, unknown>>
    }
    expect([meta.events, meta.eventPayloads.openChange]).toEqual([
      ['select', 'openChange'],
      { type: 'boolean' }
    ])
  })

  it('emits the open state the menu root reports', () => {
    /** Open states the part emitted. */
    const changes: boolean[] = []
    /** Rendered menu root element. */
    const root = ShadcnContextMenu({ onOpenChange: (open) => changes.push(open) }) as {
      readonly props: { readonly onOpenChange: (open: boolean) => void }
    }
    root.props.onOpenChange(true)
    root.props.onOpenChange(false)
    expect(changes).toEqual([true, false])
  })
})
