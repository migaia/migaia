/**
 * Drop target leaf (`studio:drop-target`): an element around the nodes metadata composes inside it
 * that accepts part drops. A drag over it allows the drop and marks the element with
 * `data-drop-over`; leaving or dropping clears the mark. A drop reports the part id read from the
 * browser drag data, or the `fallback` id when the drag carries none. It also reports press and
 * pointer enter and leave, so a tree row needs no other wrapper. Reading drag data needs the DOM
 * `DataTransfer`, so the leaf declares an escape.
 */
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import dropTargetPart, { StudioDropTarget } from '../src/parts/drop-target/index.tsx'

/** Element a drag event targets, recording the drop-over mark. */
class FakeTarget {
  /** Attributes set on the element. */
  readonly attrs = new Map<string, string>()
  /** Sets attribute `name`. */
  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value)
  }
  /** Removes attribute `name`. */
  removeAttribute(name: string): void {
    this.attrs.delete(name)
  }
}

/** Drag event with drag data `data` on `target`, recording default and propagation stops. */
function dragEvent(target: FakeTarget, data: Readonly<Record<string, string>> = {}) {
  return {
    currentTarget: target,
    dataTransfer: { getData: (type: string) => data[type] ?? '', dropEffect: 'none' },
    prevented: false,
    stopped: false,
    preventDefault() {
      this.prevented = true
    },
    stopPropagation() {
      this.stopped = true
    }
  }
}

/** Drag event shape the rendered element handlers receive. */
type IDragEvent = ReturnType<typeof dragEvent>

/** Handlers of the rendered element. */
type IDropTargetElement = ReactElement<{
  readonly onDragOver: (event: IDragEvent) => void
  readonly onDragLeave: (event: IDragEvent) => void
  readonly onDrop: (event: IDragEvent) => void
  readonly onClick: () => void
  readonly onMouseEnter: () => void
  readonly onMouseLeave: () => void
}>

describe('StudioDropTarget', () => {
  it('declares a DOM escape, its props, examples, attrs marker and events', () => {
    /** Part metadata as declared. */
    const meta = dropTargetPart as unknown as {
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
      meta.container,
      meta.marker,
      Object.keys(meta.props),
      Object.keys(meta.props).filter((prop) => !shown.has(prop)),
      meta.events,
      meta.eventPayloads
    ]).toEqual([
      'dom-measure',
      true,
      'attrs',
      ['fallback', 'className', 'testId'],
      [],
      ['drop', 'press', 'hoverStart', 'hoverEnd'],
      {
        drop: { type: 'string' },
        press: 'studio-action',
        hoverStart: 'studio-action',
        hoverEnd: 'studio-action'
      }
    ])
  })

  it('renders an element with its attrs, class, test id and children', () => {
    const html = renderToStaticMarkup(
      createElement(
        StudioDropTarget,
        { className: 'row', testId: 'drop', attrs: { 'data-outline-node': 'root' } },
        'root'
      )
    )
    expect(html).toBe('<div data-outline-node="root" class="row" data-testid="drop">root</div>')
  })

  it('allows a drag over, marks the element and clears the mark on leave', () => {
    /** Rendered element. */
    const element = StudioDropTarget({}) as IDropTargetElement
    /** Element under the drag. */
    const target = new FakeTarget()
    /** Drag over event. */
    const over = dragEvent(target)
    element.props.onDragOver(over)
    /** Mark while the drag is over. */
    const marked = target.attrs.get('data-drop-over')
    element.props.onDragLeave(dragEvent(target))
    expect([over.prevented, over.stopped, marked, target.attrs.has('data-drop-over')]).toEqual([
      true,
      true,
      'true',
      false
    ])
  })

  it('reports the dropped part id from the first drag type that has one, else the fallback', () => {
    /** Reported drops. */
    const dropped: string[] = []
    /** Rendered element with a fallback id. */
    const element = StudioDropTarget({
      fallback: 'shadcn:card',
      onDrop: (id) => dropped.push(id)
    }) as IDropTargetElement
    /** Element under the drag. */
    const target = new FakeTarget()
    target.setAttribute('data-drop-over', 'true')
    /** Drop carrying a part id under the plain text type only. */
    const drop = dragEvent(target, { 'text/plain': 'shadcn:button' })
    element.props.onDrop(drop)
    element.props.onDrop(dragEvent(target, { 'text/part': 'a', 'application/x-part-id': 'b' }))
    element.props.onDrop(dragEvent(target))
    expect([drop.prevented, drop.stopped, target.attrs.has('data-drop-over'), dropped]).toEqual([
      true,
      true,
      false,
      ['shadcn:button', 'a', 'shadcn:card']
    ])
  })

  it('reports nothing for a drop without a part id or fallback', () => {
    /** Reported drops. */
    const dropped: string[] = []
    /** Rendered element without a fallback. */
    const element = StudioDropTarget({ onDrop: (id) => dropped.push(id) }) as IDropTargetElement
    element.props.onDrop(dragEvent(new FakeTarget()))
    expect(dropped).toEqual([])
  })

  it('reports press, pointer enter and pointer leave', () => {
    /** Reported events. */
    const reported: string[] = []
    /** Rendered element. */
    const element = StudioDropTarget({
      onPress: () => reported.push('press'),
      onHoverStart: () => reported.push('enter'),
      onHoverEnd: () => reported.push('leave')
    }) as IDropTargetElement
    element.props.onMouseEnter()
    element.props.onClick()
    element.props.onMouseLeave()
    expect(reported).toEqual(['enter', 'press', 'leave'])
  })
})
