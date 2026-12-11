import { afterEach, describe, expect, it } from 'vitest'
import { checkProject, type IFinding } from '../src/check.ts'
import { HostErrorCode } from '../src/error-code.ts'
import { scanProject } from '../src/scan.ts'
import { cleanupFlowProjects, flowProject } from './helpers/flow-fixture.ts'

afterEach(cleanupFlowProjects)

/** Model module with `config` as the `defineModel` argument and `body` appended. */
function modelSource(config: string, body = ''): string {
  return `import { defineModel } from '@migaia/part-host'\nexport default defineModel(${config})\n${body}\n`
}

/** Messages of the findings reported at `path`. */
function messagesAt(findings: readonly IFinding[], path: string): string[] {
  return findings.filter((f) => f.path === path).map((f) => f.message)
}

/** Fields block shared by the schema-contract models. */
const FIELDS = `fields: { name: { type: 'string' } }`

describe('model schema contract', () => {
  it('checks schema exports, Standard Schema literals and adapters', async () => {
    /** Findings for models covering each schema declaration form. */
    const findings = checkProject(
      await scanProject(
        flowProject({
          'models/no-export.ts': modelSource(`{ ${FIELDS}, schema: 'schema' }`),
          'models/literal.ts': modelSource(
            `{ ${FIELDS}, schema: 'schema' }`,
            `export const schema = ('text' as const)`
          ),
          'models/array.ts': modelSource(
            `{ ${FIELDS}, schema: 'schema' }`,
            'export const schema = []'
          ),
          'models/template.ts': modelSource(
            `{ ${FIELDS}, schema: 'schema' }`,
            'export const schema = `x`'
          ),
          'models/plain-object.ts': modelSource(
            `{ ${FIELDS}, schema: 'schema' }`,
            'export const schema = { validate: 1 }'
          ),
          'models/standard.ts': modelSource(
            `{ ${FIELDS}, schema: 'schema' }`,
            `export const schema = { '~standard': { version: 1 } }`
          ),
          'models/spread.ts': modelSource(
            `{ ${FIELDS}, schema: 'schema' }`,
            'const base = {}\nexport const schema = { ...base }'
          ),
          'models/call.ts': modelSource(
            `{ ${FIELDS}, schema: 'schema' }`,
            'declare function make(): unknown\nexport const schema = make()'
          ),
          'models/renamed.ts': modelSource(
            `{ ${FIELDS}, schema: 'schema' }`,
            'const local = 1\nexport { local as schema }'
          ),
          'models/flagged.ts': modelSource(
            `{ ${FIELDS}, schema: 'schema', standardSchema: true }`,
            'export const schema = 1'
          ),
          'models/adapter.ts': modelSource(
            `{ ${FIELDS}, schema: 'schema', adapter: 'zod' }`,
            'export const schema = 1'
          )
        })
      )
    )
    expect(messagesAt(findings, 'models/no-export.ts')).toEqual([
      `[${HostErrorCode.INVALID_MODEL_SCHEMA}] model schema "schema" is invalid: named export not found`
    ])
    /** Literal schema message. */
    const literalMessage = `[${HostErrorCode.INVALID_MODEL_SCHEMA}] model schema "schema" is invalid: must implement Standard Schema (~standard) or declare an adapter`
    expect(messagesAt(findings, 'models/literal.ts')).toEqual([literalMessage])
    expect(messagesAt(findings, 'models/array.ts')).toEqual([literalMessage])
    expect(messagesAt(findings, 'models/template.ts')).toEqual([literalMessage])
    expect(messagesAt(findings, 'models/plain-object.ts')).toEqual([
      `[${HostErrorCode.INVALID_MODEL_SCHEMA}] model schema "schema" is invalid: object literal is missing "~standard" and no adapter is declared`
    ])
    for (const ok of ['standard', 'spread', 'call', 'renamed', 'flagged']) {
      expect(messagesAt(findings, `models/${ok}.ts`)).toEqual([])
    }
    expect(messagesAt(findings, 'models/adapter.ts')).toEqual([
      `[${HostErrorCode.UNKNOWN_PLUGIN_EXTENSION}] unknown schema adapter "zod" (none registered)`
    ])
  })

  it('reports enum fields without options and unknown field types', async () => {
    /** Findings for a model with bad field declarations. */
    const findings = checkProject(
      await scanProject(
        flowProject({
          'models/bad-fields.ts': modelSource(
            `{ fields: { kind: { type: 'enum' }, empty: { type: 'enum', options: [] }, ok: { type: 'enum', options: ['a'] }, when: { type: 'datetime' } } }`
          )
        })
      )
    )
    /** Messages for the model. */
    const messages = messagesAt(findings, 'models/bad-fields.ts')
    expect(messages).toContain(
      `[${HostErrorCode.MODEL_ENUM_OPTIONS_MISSING}] model field "kind" is an enum without options; list the values it may hold`
    )
    expect(messages).toContain(
      `[${HostErrorCode.MODEL_ENUM_OPTIONS_MISSING}] model field "empty" is an enum without options; list the values it may hold`
    )
    expect(messages.filter((m) => m.includes('"ok"'))).toEqual([])
    expect(messages.find((m) => m.includes('"when"'))).toMatch(
      /^\[MODEL_FIELD_TYPE_UNKNOWN\] model field "when" has unsupported type "datetime"; use one of: /
    )
  })
})

describe('page forms and fragment slots', () => {
  it('reports missing models, unknown engines, fragments and slot problems', async () => {
    /** Findings for a page exercising each form and slot rule. */
    const findings = checkProject(
      await scanProject(
        flowProject({
          'models/profile.ts': modelSource(`{ ${FIELDS} }`),
          'fragments/panel.json': JSON.stringify({
            id: 'panel',
            slots: { body: { required: true }, footer: { required: false } },
            root: {
              id: 'panel-root',
              part: 'box',
              children: [
                { id: 'panel-body', part: 'box', slot: 'body' },
                { id: 'panel-footer', part: 'box', slot: 'footer' }
              ]
            }
          }),
          'pages/home.json': JSON.stringify({
            id: 'home',
            route: '/',
            root: {
              id: 'home-root',
              part: 'box',
              children: [
                { id: 'f1', part: 'box', form: { model: 'ghost' } },
                { id: 'f2', part: 'box', form: { model: 'profile', engine: 'formik' } },
                { id: 'g1', part: '', fragment: 'nowhere' },
                {
                  id: 'p1',
                  part: '',
                  fragment: 'panel',
                  slots: { extra: { part: 'box' }, footer: { part: 'ghost-part' } }
                },
                { id: 'p2', part: '', fragment: 'panel', slots: { body: { part: 'box' } } }
              ]
            }
          })
        })
      )
    )
    /** Messages for the page. */
    const messages = messagesAt(findings, 'pages/home.json')
    expect(messages).toContain(`[${HostErrorCode.UNIT_NOT_FOUND}] node "f1": unknown model "ghost"`)
    expect(messages).toContain(
      `[${HostErrorCode.UNKNOWN_PLUGIN_EXTENSION}] node "f2": unknown form engine "formik" (none registered)`
    )
    expect(messages).toContain(
      `[${HostErrorCode.UNIT_NOT_FOUND}] node "g1": unknown fragment "nowhere"`
    )
    expect(messages).toContain(
      `[${HostErrorCode.UNKNOWN_SLOT}] node "p1": fragment "panel" does not declare slot "extra"`
    )
    expect(messages).toContain('node "p1" › slot "footer": unknown part "ghost-part"')
    expect(messages).toContain(
      `[${HostErrorCode.MISSING_REQUIRED_SLOT}] node "p1": fragment "panel" requires slot "body"`
    )
    expect(messages.filter((m) => m.includes('node "p2"'))).toEqual([])
  })
})
