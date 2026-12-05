/**
 * Drag source leaf (`studio:drag-source`): a draggable element showing its label; it owns no nodes,
 * so the address of a drag is the drag source itself. Starting a drag writes the payload into the
 * browser drag data under the part drag types, allows a copy, and reports the payload; ending it
 * reports the end. A drag of its own `dragType` writes that type alone and allows a move, so a drop
 * target of parts never reads it; a disabled source does not drag. Writing drag data needs the DOM
 * `DataTransfer`, so the leaf declares an escape.
 */
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import dragSourcePart, { StudioDragSource } from '../src/parts/drag-source/index.tsx'

/** Drag data written by a drag start. */
class FakeDataTransfer {
  /** Data written per type, in write order. */
  readonly data: [string, string][] = []
  /** Allowed drop effect. */
  effectAllowed = 'uninitialized'
  /** Records `value` under `type`. */
  setData(type: string, value: string): void {
    this.data.push([type, value])
  }
}

describe('StudioDragSource', () => {
  it('declares a DOM escape, its props, examples, attrs marker and drag events', () => {
    /** Part metadata as declared. */
    const meta = dragSourcePart as unknown as {
      readonly escape?: { readonly kind: string }
      readonly container?: boolean
      readonly marker?: string
      readonly props: Readonly<Record<string, unknown>>
      readonly examples: readonly Readonly<Record<string, unknown>>[]
      readonly events: readonly string[]
      readonly eventPayloads: Readonly<Record<string, unknown>>
    }
    /** Props some example sets. */
    const shown = new Set(meta.examples.flatMap((example) => Object.keys(example)))
    expect([
      meta.escape?.kind,
      meta.container === true,
      meta.marker,
      Object.keys(meta.props),
      Object.keys(meta.props).filter((prop) => !shown.has(prop)),
      meta.events,
      meta.eventPayloads
    ]).toEqual([
      'dom-measure',
      false,
      'attrs',
      ['payload', 'label', 'className', 'testId', 'dragType', 'disabled'],
      [],
      ['dragStart', 'dragEnd'],
      { dragStart: { type: 'string' }, dragEnd: 'studio-action' }
    ])
  })

  it('renders a draggable element with its attrs, class, test id and label', () => {
    const html = renderToStaticMarkup(
      createElement(StudioDragSource, {
        payload: 'shadcn:button',
        label: 'Button',
        className: 'chip',
        testId: 'drag',
        attrs: { 'data-palette-part': 'shadcn:button' }
      })
    )
    expect(html).toBe(
      '<div data-palette-part="shadcn:button" class="chip" draggable="true" data-testid="drag">Button</div>'
    )
  })

  it('writes the payload under every part drag type, allows a copy and reports start and end', () => {
    /** Reported events. */
    const reported: unknown[] = []
    /** Rendered element. */
    const element = StudioDragSource({
      payload: 'order-card',
      onDragStart: (id) => reported.push(['start', id]),
      onDragEnd: () => reported.push(['end'])
    }) as ReactElement<{
      readonly onDragStart: (event: { readonly dataTransfer: FakeDataTransfer }) => void
      readonly onDragEnd: () => void
    }>
    /** Drag data of the drag. */
    const dataTransfer = new FakeDataTransfer()
    element.props.onDragStart({ dataTransfer })
    element.props.onDragEnd()
    expect([dataTransfer.data, dataTransfer.effectAllowed, reported]).toEqual([
      [
        ['text/part', 'order-card'],
        ['application/x-part-id', 'order-card'],
        ['text/plain', 'order-card']
      ],
      'copy',
      [['start', 'order-card'], ['end']]
    ])
  })

  it('writes a drag of its own type alone and allows a move', () => {
    /** Reported starts. */
    const reported: string[] = []
    /** Rendered element with its own drag type. */
    const element = StudioDragSource({
      payload: 'press:steps|1',
      dragType: 'application/x-part-step',
      onDragStart: (payload) => reported.push(payload)
    }) as ReactElement<{
      readonly onDragStart: (event: { readonly dataTransfer: FakeDataTransfer }) => void
    }>
    /** Drag data of the drag. */
    const dataTransfer = new FakeDataTransfer()
    element.props.onDragStart({ dataTransfer })
    expect([dataTransfer.data, dataTransfer.effectAllowed, reported]).toEqual([
      [['application/x-part-step', 'press:steps|1']],
      'move',
      ['press:steps|1']
    ])
  })

  it('does not drag while disabled', () => {
    /** Reported starts. */
    const reported: string[] = []
    /** Rendered disabled element. */
    const element = StudioDragSource({
      payload: 'order-card',
      disabled: true,
      onDragStart: (payload) => reported.push(payload)
    }) as ReactElement<{
      readonly draggable: boolean
      readonly onDragStart: (event: {
        readonly dataTransfer: FakeDataTransfer
        preventDefault(): void
      }) => void
    }>
    /** Drag data of the drag. */
    const dataTransfer = new FakeDataTransfer()
    /** True once the start was cancelled. */
    let prevented = false
    element.props.onDragStart({
      dataTransfer,
      preventDefault: () => {
        prevented = true
      }
    })
    expect([element.props.draggable, dataTransfer.data, prevented, reported]).toEqual([
      false,
      [],
      true,
      []
    ])
  })
})
