import { describe, expect, it } from 'vitest'
import { formDirty, issuesByField, type IPartNode } from '../src/index.ts'
import { rulesOf } from './fixtures/metadata.ts'

/** Box root with a form binding. */
const form = (binding: Record<string, unknown>): IPartNode =>
  ({ tag: 'box@1', form: binding }) as IPartNode
/** Initial value read from a resource. */
const initial = { $resource: 'cmd.org.listProjects@1', path: 'data' }

describe('form binding', () => {
  it('checks the effect, fields, state and version source', () => {
    expect(
      rulesOf(
        form({ effect: 'cmd.org.updateProject@1', state: 'page.form', fields: ['title'], initial })
      )
    ).toEqual([])
    expect(
      rulesOf(
        form({ effect: 'cmd.org.updateProject@1', state: 'page.form', fields: ['nope'], initial })
      )
    ).toEqual(['form.fields'])
    expect(rulesOf(form({ effect: 'cmd.org.listProjects@1', state: 'page.form' }))).toEqual([
      'form.effect'
    ])
    expect(
      rulesOf(form({ effect: 'cmd.org.updateProject@1', state: 'Bad Path', initial }))
    ).toEqual(['form.state'])
    expect(rulesOf(form({ effect: 'cmd.org.updateProject@1', state: 'page.form' }))).toEqual([
      'form.version'
    ])
    expect(
      rulesOf(
        form({
          effect: 'cmd.org.updateProject@1',
          state: 'page.form',
          version: { $state: 'page.v' }
        })
      )
    ).toEqual([])
  })

  it('accepts $merge args and reports bad $ keys', () => {
    expect(
      rulesOf(
        form({
          effect: 'cmd.org.updateProject@1',
          state: 'page.form',
          initial,
          args: {
            $merge: [{ $state: 'page.form.values' }, { project: { $route: 'params.project' } }]
          }
        })
      )
    ).toEqual([])
    expect(
      rulesOf(
        form({ effect: 'cmd.org.updateProject@1', state: 'page.form', initial, args: { $bad: 1 } })
      )
    ).toEqual(['events.args-binding'])
  })

  it('computes dirtiness and groups issues', () => {
    expect(formDirty({ values: { a: { b: [1] } }, saved: { a: { b: [1] } } })).toBe(false)
    expect(formDirty({ values: { a: { b: [1] } }, saved: { a: { b: [2] } } })).toBe(true)
    expect(
      issuesByField([
        { path: 'title', message: 'a' },
        { path: 'tags.1', message: 'b' },
        { path: 'title', message: 'c' }
      ] as never)
    ).toEqual({ title: ['a', 'c'], tags: ['b'] })
  })
})
