import { describe, expect, it } from 'vitest'
import {
  BuiltinKind,
  MessageRule,
  checkMessages,
  createRuleEngine,
  parseBlueprint
} from '../src/index.ts'
import { builtinRules } from '../src/doctor/index.ts'
import { createTestCatalog } from './fixtures/catalog.ts'

describe('static message catalog and blueprint checks', () => {
  it('reports missing, extra, mismatched args and unknown error targets in checkMessages', () => {
    /** Catalog check issues. */
    const issues = checkMessages({
      namespaces: [
        {
          namespace: 'demo',
          defaultLocale: 'en',
          catalogs: {
            en: { a: 'Alpha', b: 'Hi {name}' },
            'zh-CN': { b: '你好', c: '额外' }
          },
          errors: { 'part.catalog': { X: 'error.x' } }
        }
      ]
    })

    expect(
      issues.map((issue) => ({ rule: issue.rule, path: issue.path, severity: issue.severity }))
    ).toEqual([
      { rule: MessageRule.missing, path: 'zh-CN/a', severity: 'error' },
      { rule: MessageRule.args, path: 'zh-CN/b', severity: 'error' },
      { rule: MessageRule.extra, path: 'zh-CN/c', severity: 'warning' },
      { rule: MessageRule.errorTarget, path: 'error.x', severity: 'error' }
    ])
  })

  it('reports unknown, undeclared-namespace and malformed $t references in blueprints', () => {
    /** Catalog with a box part and the demo messages descriptor. */
    const catalog = createTestCatalog([
      { kind: BuiltinKind.part, id: 'box@1' },
      {
        kind: BuiltinKind.messages,
        id: 'messages.demo@1',
        default: 'en',
        locales: ['en', 'zh-CN'],
        keys: ['a', 'b']
      }
    ])
    /** Blueprint containing all four message.unknown cases including nested args. */
    const blueprint = parseBlueprint({
      id: 'bp',
      version: 1,
      title: { $t: 'demo:zzz' },
      root: {
        tag: 'box@1',
        id: 'root',
        facets: {
          props: {
            a: { $t: 'nope:a' },
            b: { $t: 'Demo:a' },
            items: [{ label: { $t: 'demo:a', args: { n: { $t: 'demo:yyy' } } } }]
          }
        }
      }
    })
    /** Rule engine with all built-in rules. */
    const engine = createRuleEngine({ rules: builtinRules, catalog })
    /** Reported message.unknown issues. */
    const issues = engine
      .run('resolved', blueprint)
      .filter((issue) => issue.rule === MessageRule.unknown)

    expect(issues).toHaveLength(4)
    expect(issues.map((issue) => issue.path)).toEqual([
      '/title',
      '/facets/props/a',
      '/facets/props/b',
      '/facets/props/items/0/label/args/n'
    ])
    // Distinct messageKeys for key, namespace, and syntax errors.
    expect(new Set(issues.map((issue) => issue.messageKey)).size).toBe(3)
  })

  it('checks $t references inside node.form.initial', () => {
    /** Catalog with a box part and the demo messages descriptor. */
    const catalog = createTestCatalog([
      { kind: BuiltinKind.part, id: 'box@1' },
      {
        kind: BuiltinKind.messages,
        id: 'messages.demo@1',
        default: 'en',
        locales: ['en'],
        keys: ['a']
      }
    ])
    /** Blueprint with an unknown $t reference inside form.initial. */
    const blueprint = parseBlueprint({
      id: 'bp-form-initial',
      version: 1,
      root: {
        tag: 'box@1',
        id: 'root',
        form: {
          effect: 'cmd.save@1',
          state: 'page.draft',
          initial: { label: { $t: 'demo:missing' } }
        }
      }
    })
    /** Rule engine with all built-in rules. */
    const engine = createRuleEngine({ rules: builtinRules, catalog })
    /** Reported message.unknown issues. */
    const issues = engine
      .run('resolved', blueprint)
      .filter((issue) => issue.rule === MessageRule.unknown)

    expect(issues.map((issue) => issue.path)).toEqual(['/form/initial/label'])
  })

  it('checks $t references inside node.state.initial', () => {
    /** Catalog with a box part and the demo messages descriptor. */
    const catalog = createTestCatalog([
      { kind: BuiltinKind.part, id: 'box@1' },
      {
        kind: BuiltinKind.messages,
        id: 'messages.demo@1',
        default: 'en',
        locales: ['en'],
        keys: ['a']
      }
    ])
    /** Blueprint with an unknown $t reference inside node.state.initial. */
    const blueprint = parseBlueprint({
      id: 'bp-state-initial',
      version: 1,
      root: {
        tag: 'box@1',
        id: 'root',
        state: {
          initial: { heading: { $t: 'demo:missing' } }
        }
      }
    })
    /** Rule engine with all built-in rules. */
    const engine = createRuleEngine({ rules: builtinRules, catalog })
    /** Reported message.unknown issues. */
    const issues = engine
      .run('resolved', blueprint)
      .filter((issue) => issue.rule === MessageRule.unknown)

    expect(issues.map((issue) => issue.path)).toEqual(['/state/initial/heading'])
  })
})
