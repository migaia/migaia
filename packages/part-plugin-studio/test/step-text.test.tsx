/**
 * A text argument of a step leaves the chain row as a step text edit: it names its kind, the event,
 * the path from the chain to the step and the zh/en pair, so the editor writes it through the same
 * text edit as a prop or aria text.
 */
import { act, createElement } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { mounted, mountWindow, typeInto, unmountWindow } from './jsdom-window.ts'
import { StudioEventChainRow } from '../src/parts/event-chain-row/index.tsx'
import type { IStepTextDetail } from '../src/parts/event-step-row/step-context.ts'

afterEach(unmountWindow)

describe('step text', () => {
  it('leaves the row as a step text edit with its event and path', async () => {
    const win = mountWindow()
    const { createRoot } = await import('react-dom/client')
    /** Text edits the chain row emitted. */
    const texts: IStepTextDetail[] = []
    mounted.root = createRoot(win.document.getElementById('root') as HTMLElement)
    act(() =>
      mounted.root?.render(
        createElement(StudioEventChainRow, {
          item: { event: 'press', chain: { steps: [{ dialog: 'confirm' }] } },
          locale: 'zh',
          onText: (detail: IStepTextDetail) => texts.push(detail)
        } as never)
      )
    )
    /** Chinese field of the dialog title. */
    const zhField = win.document.querySelector<HTMLInputElement>(
      '[data-testid="step-arg-title-zh"]'
    )
    act(() => typeInto(win, zhField, '确认'))
    act(() => {
      zhField?.dispatchEvent(new win.FocusEvent('focusout', { bubbles: true }))
    })
    expect(texts).toEqual([
      { kind: 'step', event: 'press', path: ['steps', 0], name: 'title', zh: '确认', en: '' }
    ])
  })
})
