/**
 * `motion:stage` is a plain container leaf: one `<div>` holding its children, with the test id and
 * class the node sets. It renders no label of its own; a caption is a child node in metadata.
 */
import { createElement } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { MotionStage } from '../src/motion/parts/stage/index.tsx'
import { mountReact, type IMountedTestRoot } from './helpers/react-mount.ts'

/** Mounted roots removed after each test. */
const mounted: IMountedTestRoot[] = []

afterEach(async () => {
  for (const root of mounted.splice(0)) await root.unmount()
})

describe('motion:stage', () => {
  it('renders its children in one div and no label of its own', async () => {
    /** Stage with a child and a label prop a caller may still pass. */
    const root = await mountReact(
      createElement(
        MotionStage,
        { testId: 'stage', className: 'p-3', label: 'Ignored' } as never,
        createElement('span', { 'data-child': '' })
      )
    )
    mounted.push(root)
    /** Rendered stage. */
    const stage = root.container.querySelector('[data-testid="stage"]')
    expect(stage?.tagName).toBe('DIV')
    expect(stage?.className).toBe('p-3')
    expect(stage?.querySelector('[data-child]')).not.toBeNull()
    expect(stage?.querySelector('[data-motion-stage-label]')).toBeNull()
  })
})
