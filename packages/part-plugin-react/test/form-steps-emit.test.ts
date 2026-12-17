/**
 * The `validateForm` and `setField` page steps call the field adapters of the nearest form's
 * engine: the built-in adapters when the form names no engine, and the adapters an engine plugin
 * declares in its `scope` otherwise. `validateForm` is awaited and yields its outcome to `then`, so
 * `{ $result: 'ok' }` can gate the next step; `setField` passes the step value and the
 * `onlyIfPristine` flag.
 */
import { afterEach, describe, expect, it } from 'vitest'
import type { IPartPlugin } from '@migaia/part-host'
import {
  createFixtureRoot,
  emitFixture,
  nodeBlock,
  putPage,
  putPart,
  putUnit,
  removeFixtureRoots
} from './helpers/emitters-fixture.ts'

afterEach(() => {
  removeFixtureRoots()
})

/** Test engine plugin declaring its own field adapters. */
const FAKE_ENGINE: IPartPlugin = {
  name: 'fake-form-engine',
  formEmitters: {
    fake: {
      name: 'fake',
      emitForm: (ctx) => {
        ctx.lines.push(`  const ${ctx.formVar} = fakeForm()`)
      },
      scope: {
        modulePath: 'fake-engine/runtime',
        fieldHandle: 'useFakeField',
        stateHandle: 'useFakeState',
        submit: 'submitFake',
        reset: 'resetFake',
        validate: 'validateFake',
        setField: 'setFakeField'
      }
    }
  }
}

/** Emits a wizard page whose form uses `engine` and returns the generated page module. */
async function emitWizard(engine: string | undefined): Promise<string> {
  /** Fixture project root. */
  const root = createFixtureRoot()
  putPart(root, 'box', 'Box', ['press', 'change'])
  putUnit(
    root,
    'models',
    'project',
    'defineModel',
    `{ fields: { title: { type: 'string', required: true }, id: { type: 'string', required: true } } }`
  )
  putUnit(
    root,
    'stores',
    'wizard',
    'defineStore',
    `{ initial: 'initial' }`,
    `export const initial = { step: 0 }`
  )
  putPage(root, {
    id: 'wizard',
    route: '/wizard',
    root: {
      id: 'form',
      part: 'box',
      form: engine === undefined ? { model: 'project' } : { model: 'project', engine },
      children: [
        {
          id: 'title',
          part: 'box',
          on: {
            change: {
              steps: [
                { setField: { field: 'id', value: { $event: true }, onlyIfPristine: true } },
                { setField: { field: 'title', value: 'fixed' } }
              ]
            }
          }
        },
        {
          id: 'next',
          part: 'box',
          on: {
            press: {
              steps: [
                {
                  validateForm: ['title', 'id'],
                  // oxlint-disable-next-line unicorn/no-thenable -- `then` is the step-chain key of the page contract, never awaited.
                  then: [
                    { when: { $result: 'ok' }, set: { store: 'wizard', select: 'step' }, value: 1 }
                  ]
                }
              ]
            }
          }
        }
      ]
    }
  })
  /** Generated files. */
  const out = await emitFixture(root, { plugins: [FAKE_ENGINE] })
  return out.file('pages/wizard.tsx')
}

describe('form field steps', () => {
  it('emits the built-in validate and set adapters', async () => {
    /** Generated page module. */
    const source = await emitWizard(undefined)
    /** Next button node. */
    const next = nodeBlock(source, 'next')
    expect(next).toContain(
      'const __res_0: unknown = await validateBuiltinFields(formScope, ["title","id"])'
    )
    expect(next).toContain('(__res_0 as any)?.["ok"]')
    /** Title field node. */
    const title = nodeBlock(source, 'title')
    expect(title).toContain('setBuiltinField(formScope, "id", detail, true)')
    expect(title).toContain('setBuiltinField(formScope, "title", "fixed", false)')
    expect(source).toMatch(/import \{[^}]*\bvalidateBuiltinFields\b[^}]*\}/)
    expect(source).toMatch(/import \{[^}]*\bsetBuiltinField\b[^}]*\}/)
  })

  it('emits the adapters an engine plugin declares', async () => {
    /** Generated page module. */
    const source = await emitWizard('fake')
    expect(nodeBlock(source, 'next')).toContain('await validateFake(formScope, ["title","id"])')
    expect(nodeBlock(source, 'title')).toContain('setFakeField(formScope, "id", detail, true)')
    expect(source).toMatch(
      /import \{[^}]*\bvalidateFake\b[^}]*\} from ['"]fake-engine\/runtime['"]/
    )
  })
})
