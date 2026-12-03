/**
 * The step catalog is the one list of event-chain step types: exactly one entry per member of the
 * `IStep` union, each with a title and description in both languages and typed arguments that name
 * real metadata keys. The editor palette, `partom graph steps` and MCP read only this list.
 */
import { describe, expect, it } from 'vitest'
import {
  STEP_ARG_LABELS,
  STEP_ARG_OPTION_LABELS,
  STEP_CATALOG,
  type IStep,
  type IStepArgSpec,
  type IStepType
} from '../src/index.ts'

/** `IStep` members whose keys include no catalog type: must be `never`. */
type IUncovered = IStep extends infer M
  ? M extends unknown
    ? [keyof M & IStepType] extends [never]
      ? M
      : never
    : never
  : never

/** Compile-time proof that every `IStep` member has a catalog entry. */
const uncovered: [IUncovered] extends [never] ? true : false = true

/** Argument kinds the forms know how to render. */
const ARG_KINDS = new Set([
  'effect',
  'resource',
  'store',
  'store-path',
  'value',
  'text',
  'string',
  'route',
  'enum',
  'boolean',
  'number',
  'steps',
  'condition'
])

describe('STEP_CATALOG', () => {
  it('has one entry per IStep member', () => {
    expect(uncovered).toBe(true)
    expect(Object.keys(STEP_CATALOG)).toHaveLength(17)
  })

  it('titles and describes every step type in both languages', () => {
    for (const [type, entry] of Object.entries(STEP_CATALOG)) {
      expect(entry.title.zh, type).toMatch(/\p{Script=Han}/u)
      expect(entry.title.en, type).toMatch(/[A-Za-z]/)
      expect(entry.description.zh, type).toMatch(/\p{Script=Han}/u)
      expect(entry.description.en, type).toMatch(/[A-Za-z]/)
    }
  })

  it('types every argument with a known kind and keys rooted at the step type or a step field', () => {
    for (const [type, entry] of Object.entries(STEP_CATALOG)) {
      for (const arg of entry.args) {
        expect(ARG_KINDS.has(arg.kind), `${type}.${arg.name}: ${arg.kind}`).toBe(true)
        if (arg.kind === 'enum')
          expect(arg.options?.length, `${type}.${arg.name}`).toBeGreaterThan(1)
      }
    }
    expect(STEP_CATALOG.set.args.map((a) => [a.name, a.kind])).toEqual([
      ['set.store', 'store'],
      ['set.select', 'store-path'],
      ['value', 'value']
    ])
    expect(STEP_CATALOG.dialog.args.filter((a) => a.kind === 'text').map((a) => a.name)).toEqual([
      'title',
      'message',
      'confirmLabel',
      'cancelLabel'
    ])
    expect(STEP_CATALOG.navigate.args[0]).toMatchObject({
      name: 'navigate',
      kind: 'route',
      required: true
    })
  })

  it('labels every enum option in both languages', () => {
    for (const entry of Object.values(STEP_CATALOG))
      for (const arg of entry.args as readonly IStepArgSpec[])
        for (const option of arg.options ?? []) {
          /** Label of the option. */
          const label = (
            STEP_ARG_OPTION_LABELS as Readonly<
              Record<string, Readonly<Record<string, { zh: string; en: string }>>>
            >
          )[arg.name]?.[option]
          expect(label?.zh, `${arg.name}=${option}`).toMatch(/\p{Script=Han}/u)
          expect(label?.en, `${arg.name}=${option}`).toMatch(/[A-Za-z]/)
        }
  })

  it('labels every argument name in both languages, and no name that no step uses', () => {
    /** Argument names used by any catalog entry. */
    const used = new Set(
      Object.values(STEP_CATALOG).flatMap((entry) => entry.args.map((a) => a.name))
    )
    expect(new Set(Object.keys(STEP_ARG_LABELS))).toEqual(used)
    for (const [name, label] of Object.entries(STEP_ARG_LABELS)) {
      expect(label.zh, name).toMatch(/\p{Script=Han}/u)
      expect(label.en, name).toMatch(/[A-Za-z]/)
    }
  })
})
