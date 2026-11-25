import { describe, expect, it } from 'vitest'
import type { IPartNode } from '../src/index.ts'
import { rulesOf } from './fixtures/metadata.ts'

/** Box root subscribing one event. */
const on = (event: string, args?: unknown): IPartNode => ({
  tag: 'box@1',
  facets: {
    events: { [event]: { handler: 'eff@1', ...(args === undefined ? {} : { args }) } as never }
  }
})

describe('file events', () => {
  it('accepts files declarations and reports detail conflicts and misuse', () => {
    expect(rulesOf(on('upload', { file: { $event: 'files.0' } }))).toEqual([])
    expect(rulesOf(on('bad'))).toEqual(['events.files'])
    expect(rulesOf(on('pick', { file: { $event: 'files.0' } }))).toEqual(['events.files'])
  })
})
