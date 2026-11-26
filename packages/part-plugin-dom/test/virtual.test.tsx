import { act, useState, type ReactNode } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { commands } from 'vitest/browser'
import { computeVirtualWindow } from '../src/index.ts'
import { mountReact, type IMountedTestRoot } from './helpers/react-mount.ts'

/** Active mounted React roots cleaned up after each test. */
const mountedRoots: IMountedTestRoot[] = []

afterEach(async () => {
  while (mountedRoots.length > 0) {
    /** Most recently mounted React root handle. */
    const root = mountedRoots.pop()
    if (root !== undefined) await root.unmount()
  }
})

/** Props accepted by `BrowserVirtualViewport`. */
type IBrowserVirtualViewportProps = {
  readonly rows: readonly string[]
  readonly itemHeight: number
  readonly viewportHeight: number
  readonly overscan: number
}

/** Fixed-height virtualized list driven by `computeVirtualWindow` for real Chromium scroll proof. */
function BrowserVirtualViewport(props: IBrowserVirtualViewportProps) {
  /** Live container vertical scroll offset in pixels. */
  const [scrollTop, setScrollTop] = useState(0)
  /** Active visible row window computed in O(1). */
  const win = computeVirtualWindow({
    totalCount: props.rows.length,
    itemHeight: props.itemHeight,
    viewportHeight: props.viewportHeight,
    scrollTop,
    overscan: props.overscan
  })

  /** Rendered visible row elements strictly within `[win.start, win.end)`. */
  const items: ReactNode[] = []
  for (let i = win.start; i < win.end; i += 1) {
    items.push(
      <div
        key={i}
        data-virtual-row={i}
        style={{ height: props.itemHeight, boxSizing: 'border-box' }}
      >
        {props.rows[i]}
      </div>
    )
  }

  return (
    <div
      data-testid="virtual-scroller"
      data-virtual-total={props.rows.length}
      data-virtual-start={win.start}
      data-virtual-end={win.end}
      style={{ height: props.viewportHeight, overflowY: 'auto', position: 'relative' }}
      onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
    >
      <div data-testid="virtual-spacer" style={{ height: win.totalHeight, position: 'relative' }}>
        <div style={{ transform: `translateY(${win.offsetY}px)` }}>{items}</div>
      </div>
    </div>
  )
}

describe('virtual scrolling windowing and removal of legacy *_SERVICE registrations', () => {
  it('renders only visible rows plus overscan for a 10,000-row list and updates on scroll', async () => {
    /** Ten thousand synthetic list rows. */
    const rows: string[] = Array.from({ length: 10_000 }, (_, i) => `Row #${i}`)
    /** Mounted Chromium virtual scroll container. */
    const mounted = await mountReact(
      <BrowserVirtualViewport rows={rows} itemHeight={32} viewportHeight={320} overscan={3} />
    )
    mountedRoots.push(mounted)

    /** Real scrollable DOM viewport. */
    const scroller = mounted.container.querySelector<HTMLDivElement>(
      '[data-testid="virtual-scroller"]'
    )!
    /** Full virtual spacer preserving native scrollbar proportion. */
    const spacer = mounted.container.querySelector<HTMLDivElement>(
      '[data-testid="virtual-spacer"]'
    )!
    expect(spacer.style.height).toBe('320000px')

    /** Initial visible window `[0, 13)` mounts only 13 rows instead of 10,000. */
    const initialRows = scroller.querySelectorAll('[data-virtual-row]')
    expect(initialRows.length).toBe(13)
    expect(scroller.dataset.virtualStart).toBe('0')
    expect(scroller.dataset.virtualEnd).toBe('13')
    expect(scroller.querySelector('[data-virtual-row="0"]')?.textContent).toBe('Row #0')
    expect(scroller.querySelector('[data-virtual-row="5000"]')).toBeNull()

    /** Scrolling halfway down (`scrollTop = 5000 * 32`) mounts only the middle window around row 5000. */
    await act(async () => {
      scroller.scrollTop = 5000 * 32
      scroller.dispatchEvent(new Event('scroll'))
    })
    /** Mounted DOM rows after scrolling to row 5000. */
    const middleRows = scroller.querySelectorAll('[data-virtual-row]')
    expect(middleRows.length).toBe(16)
    expect(scroller.dataset.virtualStart).toBe('4997')
    expect(scroller.dataset.virtualEnd).toBe('5013')
    expect(scroller.querySelector('[data-virtual-row="5000"]')?.textContent).toBe('Row #5000')
    expect(scroller.querySelector('[data-virtual-row="0"]')).toBeNull()

    /** Scrolling to the end clamps `end` at 10,000 and renders the final row. */
    await act(async () => {
      scroller.scrollTop = 9990 * 32
      scroller.dispatchEvent(new Event('scroll'))
    })
    expect(scroller.dataset.virtualEnd).toBe('10000')
    expect(scroller.querySelector('[data-virtual-row="9999"]')?.textContent).toBe('Row #9999')
    expect(scroller.querySelectorAll('[data-virtual-row]').length).toBeLessThan(25)
  })

  it('contains zero legacy *_SERVICE runtime registrations across workspace package sources', async () => {
    /** Node-side scan across workspace package source directories for legacy service symbols. */
    const matches = await commands.scanLegacyServices()
    expect(matches).toEqual([])
  })
})
