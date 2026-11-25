import { describe, expect, it, vi } from 'vitest'
import {
  BuiltinKind,
  MESSAGE_META_KEY,
  PartContractErrorCode,
  descriptorText,
  validateDescriptor,
  type IDescriptor
} from '../src/index.ts'

/** Sample Chinese translations map for descriptorText localization assertions. */
const ZH_MESSAGES: Readonly<Record<string, string>> = {
  'demo:shell.title': '外壳',
  'demo:shell.description': '应用外壳',
  'demo:shell.palette': '物料',
  'demo:shell.ex.title': '基础',
  'demo:shell.ex.desc': '默认外壳',
  'demo:shell.arg.heading': '标题'
}

/** Resolves a message name from `ZH_MESSAGES`, falling back to the raw name. */
function translateZh(name: string): string {
  return ZH_MESSAGES[name] ?? name
}

describe('descriptor metadata localization and validation', () => {
  it('resolves translated or fallback descriptor text for title, description, example, region and arg', () => {
    /** Sample layout part descriptor with part.i18n metadata. */
    const descriptor: IDescriptor = validateDescriptor({
      kind: BuiltinKind.part,
      id: 'shell@1',
      title: 'Shell',
      description: 'App shell',
      args: {
        type: 'object',
        properties: {
          heading: { type: 'string', title: 'Heading', description: 'Top heading' }
        }
      },
      behavior: {
        layout: {
          direction: 'row',
          regions: [
            { name: 'palette', landmark: 'complementary', label: 'Materials' },
            { name: 'canvas', landmark: 'main' }
          ]
        }
      },
      editor: {
        examples: [{ title: 'Basic', description: 'Default shell', node: { tag: 'shell@1' } }]
      },
      meta: {
        [MESSAGE_META_KEY]: {
          title: 'demo:shell.title',
          description: 'demo:shell.description',
          regions: { palette: 'demo:shell.palette' },
          examples: [{ title: 'demo:shell.ex.title', description: 'demo:shell.ex.desc' }],
          args: { heading: { title: 'demo:shell.arg.heading' } }
        }
      }
    })

    expect(descriptorText(descriptor, 'title', translateZh)).toBe('外壳')
    expect(descriptorText(descriptor, 'title')).toBe('Shell')
    expect(descriptorText(descriptor, 'description', translateZh)).toBe('应用外壳')
    expect(descriptorText(descriptor, 'description')).toBe('App shell')
    expect(descriptorText(descriptor, { region: 'palette' }, translateZh)).toBe('物料')
    expect(descriptorText(descriptor, { region: 'palette' })).toBe('Materials')
    expect(descriptorText(descriptor, { example: 0, text: 'title' }, translateZh)).toBe('基础')
    expect(descriptorText(descriptor, { example: 0, text: 'title' })).toBe('Basic')
    expect(descriptorText(descriptor, { arg: 'heading', text: 'title' }, translateZh)).toBe('标题')
    expect(descriptorText(descriptor, { arg: 'heading', text: 'title' })).toBe('Heading')
  })

  it('rejects invalid part.i18n metadata with DESCRIPTOR_INVALID', () => {
    /** Caught error from validateDescriptor. */
    let caught: unknown
    try {
      validateDescriptor({
        kind: BuiltinKind.part,
        id: 'shell@1',
        title: 'Shell',
        meta: { [MESSAGE_META_KEY]: { title: 'bad name' } }
      })
    } catch (error) {
      caught = error
    }
    expect(caught).toMatchObject({ code: PartContractErrorCode.descriptorInvalid })
  })

  it('validates messages descriptors', () => {
    /** Valid messages descriptor. */
    const valid = validateDescriptor({
      kind: BuiltinKind.messages,
      id: 'messages.demo@1',
      default: 'en',
      locales: ['en', 'zh-CN'],
      keys: ['a', 'b']
    })
    expect(valid.kind).toBe('messages')
  })

  it('ignores inherited prototype keys in descriptorText region, meta and arg schema lookups', () => {
    /** Arg properties map inheriting a schema entry from its prototype. */
    const inheritedProperties = Object.create({
      leaked: { type: 'string', title: 'Inherited title', description: 'Inherited description' }
    }) as Record<string, unknown>
    /** Minimal descriptor carrying empty part.i18n maps and prototype-inheriting arg properties. */
    const descriptor: IDescriptor = validateDescriptor({
      kind: BuiltinKind.part,
      id: 'shell@1',
      title: 'Shell',
      args: {
        type: 'object',
        properties: inheritedProperties
      },
      meta: {
        [MESSAGE_META_KEY]: {
          regions: {},
          args: {}
        }
      }
    })
    /** Spy translator that must not be invoked for prototype property names. */
    const translate = vi.fn((name: string) => name)

    expect(descriptorText(descriptor, { region: 'toString' }, translate)).toBeUndefined()
    expect(descriptorText(descriptor, { region: 'constructor' }, translate)).toBeUndefined()
    expect(
      descriptorText(descriptor, { arg: 'toString', text: 'title' }, translate)
    ).toBeUndefined()
    expect(
      descriptorText(descriptor, { arg: 'constructor', text: 'description' }, translate)
    ).toBeUndefined()
    expect(descriptorText(descriptor, { arg: 'leaked', text: 'title' }, translate)).toBeUndefined()
    expect(
      descriptorText(descriptor, { arg: 'leaked', text: 'description' }, translate)
    ).toBeUndefined()
    expect(descriptorText(descriptor, { arg: 'leaked', text: 'title' })).toBeUndefined()
    expect(descriptorText(descriptor, { arg: '__proto__', text: 'title' })).toBeUndefined()
    expect(translate).not.toHaveBeenCalled()
  })

  it('rejects messages descriptors with non-matching ids and reports accurate messages errors', () => {
    /** Invalid ids that do not conform to `messages.<namespace>@1`. */
    const badIds = ['demo@1', 'messages.demo@2', 'messages.Bad@1', 'messages.@1']
    for (const id of badIds) {
      /** Caught validation error for an invalid messages descriptor id. */
      let caught: unknown
      try {
        validateDescriptor({
          kind: BuiltinKind.messages,
          id,
          default: 'en',
          locales: ['en'],
          keys: ['a']
        })
      } catch (error) {
        caught = error
      }
      expect(caught).toMatchObject({ code: PartContractErrorCode.descriptorInvalid })
      expect((caught as Error).message).not.toContain('has invalid part.i18n metadata:')
    }

    /** Caught validation error for invalid messages descriptor fields. */
    let fieldError: unknown
    try {
      validateDescriptor({
        kind: BuiltinKind.messages,
        id: 'messages.demo@1',
        default: '',
        locales: ['en'],
        keys: ['a']
      })
    } catch (error) {
      fieldError = error
    }
    expect(fieldError).toMatchObject({ code: PartContractErrorCode.descriptorInvalid })
    expect((fieldError as Error).message).not.toContain('has invalid part.i18n metadata:')
  })
})
