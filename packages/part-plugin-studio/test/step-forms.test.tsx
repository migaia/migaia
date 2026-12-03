/**
 * Step palette and step forms read the step catalog: the palette lists every catalog entry with its
 * localized title, a new step carries the catalog defaults, every argument has its own control
 * named after the argument, text arguments are zh/en pairs, and an effect step links to its
 * source.
 */
import { STEP_ARG_LABELS, STEP_CATALOG } from '@migaia/part-host'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  followMove,
  newStep,
  optionLabel,
  readStepArg,
  stepListKey,
  stepArgTestId,
  stepTypeOf,
  StudioEventStepRow,
  StudioStepPalette,
  writeStepArg
} from '../src/runtime-entry.ts'

/** Han script, the mark of a Chinese label. */
const HAN = /\p{Script=Han}/u

describe('step catalog helpers', () => {
  it('names the type of a step by its catalog discriminant', () => {
    expect(stepTypeOf({ dialog: 'confirm', title: { $t: 'x' } })).toBe('dialog')
    expect(stepTypeOf({ set: { store: 'ui', select: 'paid' }, value: true })).toBe('set')
    expect(stepTypeOf({ submitForm: true })).toBe('submitForm')
    expect(stepTypeOf({})).toBeUndefined()
  })

  it('builds a new step from the catalog defaults and the first unit ids', () => {
    expect(newStep('dialog', {})).toEqual({ dialog: 'confirm' })
    expect(newStep('all', {})).toEqual({ all: [] })
    expect(newStep('transaction', {})).toEqual({ transaction: { stores: [], steps: [] } })
    expect(newStep('effect', { effect: 'load-orders' })).toEqual({ effect: 'load-orders' })
    expect(newStep('set', { store: 'ui' })).toEqual({ set: { store: 'ui' } })
    expect(newStep('submitForm', {})).toEqual({ submitForm: true })
  })

  it('reads and writes dotted argument names and drops emptied parents', () => {
    const step = { scrollTo: { top: 0 } }
    expect(readStepArg(step, 'scrollTo.top')).toBe(0)
    expect(writeStepArg(step, 'scrollTo.behavior', 'smooth')).toEqual({
      scrollTo: { top: 0, behavior: 'smooth' }
    })
    expect(writeStepArg({ download: { filename: 'a' } }, 'download.filename', undefined)).toEqual(
      {}
    )
    expect(step).toEqual({ scrollTo: { top: 0 } })
    expect(stepArgTestId('set.store')).toBe('step-arg-set-store')
  })
})

describe('step list helpers', () => {
  it('keys lists by event, so a drag never crosses into another chain', () => {
    expect(stepListKey('press', ['steps'])).not.toBe(stepListKey('click', ['steps']))
    expect(stepListKey('press', ['steps', 0, 'then'])).not.toBe(stepListKey('press', ['steps']))
  })

  it('keeps the open "more" area on the step it belongs to across a move', () => {
    expect(followMove(0, 1, 0)).toBe(1)
    expect(followMove(1, 1, 0)).toBe(0)
    expect(followMove(2, 0, 3)).toBe(1)
    expect(followMove(3, 0, 1)).toBe(3)
    expect(followMove(undefined, 0, 1)).toBeUndefined()
  })

  it('labels enum options in the UI language', () => {
    expect(optionLabel('scroll', 'top', 'zh')).toMatch(HAN)
    expect(optionLabel('scrollTo.behavior', 'smooth', 'en')).not.toBe('smooth')
    expect(optionLabel('scroll', 'unknown', 'zh')).toBe('unknown')
  })
})

describe('StudioStepPalette', () => {
  it('lists every catalog entry once with its localized title and description', () => {
    const html = renderToStaticMarkup(<StudioStepPalette locale="zh" open onPick={() => {}} />)
    /** `data-step-type` values in render order. */
    const types = [...html.matchAll(/data-step-type="([^"]+)"/g)].map((m) => m[1])
    expect(types).toEqual(Object.keys(STEP_CATALOG))
    expect(html).toContain('data-testid="step-palette"')
    expect(html).toContain(STEP_CATALOG.dialog.title.zh)
    expect(html).toContain(STEP_CATALOG.dialog.description.zh)
  })
})

describe('StudioEventStepRow', () => {
  it('renders a dialog step as a form with zh/en text arguments and no raw JSON box', () => {
    const html = renderToStaticMarkup(
      <StudioEventStepRow
        locale="zh"
        event="press"
        chain={{ steps: [{ dialog: 'confirm' }] }}
        step={{ dialog: 'confirm' }}
        index={0}
      />
    )
    expect(html).toContain('data-testid="event-step"')
    expect(html).toContain('data-step-type="dialog"')
    for (const id of [
      'step-arg-dialog',
      'step-arg-title-zh',
      'step-arg-title-en',
      'step-arg-message-zh',
      'step-arg-message-en',
      'step-drag-handle',
      'step-more'
    ])
      expect(html, id).toContain(`data-testid="${id}"`)
    expect(html).not.toContain('step-arg-json')
    expect(html).toMatch(HAN)
  })

  it('labels arguments in the UI language instead of their metadata keys', () => {
    const html = renderToStaticMarkup(
      <StudioEventStepRow
        locale="zh"
        event="press"
        chain={{ steps: [{ set: { store: 'filters', select: 'status' }, value: 'paid' }] }}
        step={{ set: { store: 'filters', select: 'status' }, value: 'paid' }}
        index={0}
      />
    )
    expect(html).toContain(STEP_ARG_LABELS['set.store'].zh)
    expect(html).toContain(STEP_ARG_LABELS['set.select'].zh)
    expect(html).not.toContain('>set.store<')
    expect(html).not.toContain('>set.select<')
  })

  it('labels chosen units by their titles', () => {
    const html = renderToStaticMarkup(
      <StudioEventStepRow
        locale="zh"
        event="press"
        chain={{ steps: [{ invalidate: ['order-list'] }] }}
        step={{ invalidate: ['order-list'] }}
        index={0}
        resources={[
          {
            kind: 'resource',
            id: 'order-list',
            path: 'resources/order-list.ts',
            config: { title: { zh: '订单列表', en: 'Order list' } }
          }
        ]}
      />
    )
    expect(html).toContain('订单列表')
    expect(html).not.toContain('order-list ×')
  })

  it('links an effect step to its source line and offers inline code editing', () => {
    const html = renderToStaticMarkup(
      <StudioEventStepRow
        locale="zh"
        event="press"
        chain={{ steps: [{ effect: 'load-orders' }] }}
        step={{ effect: 'load-orders' }}
        index={0}
        effects={[
          {
            kind: 'effect',
            id: 'load-orders',
            path: 'effects/load-orders.ts',
            sourceUrl: 'vscode://file/p/effects/load-orders.ts:17',
            config: { title: { zh: '加载订单列表', en: 'Load Orders' } }
          }
        ]}
      />
    )
    expect(html).toContain('data-step-type="effect"')
    expect(html).toContain('href="vscode://file/p/effects/load-orders.ts:17"')
    expect(html).toContain('data-testid="step-open-source"')
    expect(html).toContain('data-testid="step-edit-code"')
  })
})
