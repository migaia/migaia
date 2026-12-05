/**
 * Behaviour code editor leaf (`studio:code-editor`): a monospace textarea with one gutter number
 * per source line; Tab indents by two spaces and keeps the caret after the indent, which needs the
 * DOM selection, so the leaf declares an escape. Its error text helpers localize a refused save.
 */
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import codeEditorPart, { StudioCodeEditor } from '../src/parts/code-editor/index.tsx'
import { behaviourErrorText, insertIndent } from '../src/runtime-entry.ts'

/** Han script, the mark of a Chinese text. */
const HAN = /\p{Script=Han}/u

/** Source shown in the editor. */
const SOURCE = "import x from 'y'\n\nexport async function load() {\n  return 1\n}\n"

describe('StudioCodeEditor', () => {
  it('declares a DOM escape, its props, examples and a string change event', () => {
    /** Part metadata as declared. */
    const meta = codeEditorPart as unknown as {
      readonly escape?: { readonly kind: string }
      readonly props: Readonly<Record<string, unknown>>
      readonly examples: readonly Readonly<Record<string, unknown>>[]
      readonly events: readonly string[]
      readonly eventPayloads: Readonly<Record<string, unknown>>
    }
    /** Props some example sets. */
    const shown = new Set(meta.examples.flatMap((example) => Object.keys(example)))
    expect([
      meta.escape?.kind,
      Object.keys(meta.props),
      Object.keys(meta.props).filter((prop) => !shown.has(prop)),
      meta.events,
      meta.eventPayloads
    ]).toEqual([
      'dom-measure',
      ['value', 'label', 'readOnly', 'testId'],
      [],
      ['change'],
      { change: { type: 'string' } }
    ])
  })

  it('renders a gutter line per source line, the label, read-only state and test id', () => {
    const html = renderToStaticMarkup(
      <StudioCodeEditor
        value={SOURCE}
        label="加载订单列表"
        readOnly
        testId="behaviour-code-editor"
      />
    )
    /** Line numbers in the gutter, one per text line of its single element. */
    const lines = (/data-gutter=""[^>]*>([^<]*)</.exec(html)?.[1] ?? '').split('\n').map(Number)
    /** Textarea markup. */
    const area = /<textarea[^>]*>/.exec(html)?.[0] ?? ''
    expect([
      lines,
      area.includes('aria-label="加载订单列表"'),
      area.includes('readOnly=""')
    ]).toEqual([[1, 2, 3, 4, 5, 6], true, true])
    expect(area).toContain('data-testid="behaviour-code-editor"')
  })
})

describe('behaviour code helpers', () => {
  it('inserts two spaces at the caret and replaces a selection', () => {
    expect(insertIndent('ab', 1, 1)).toEqual({ value: 'a  b', caret: 3 })
    expect(insertIndent('abcd', 1, 3)).toEqual({ value: 'a  d', caret: 3 })
  })

  it('localizes a parse error with its line and column', () => {
    /** Refused save as the server reports it. */
    const error = { code: 'PARSE_FAILED', message: 'x.ts: Unexpected token (line 3, column 31)' }
    expect(behaviourErrorText(error, 'zh')).toMatch(HAN)
    expect(behaviourErrorText(error, 'zh')).toContain('3')
    expect(behaviourErrorText(error, 'en')).toContain('line 3')
  })

  it('localizes an unknown failure without dropping its detail', () => {
    /** Refused save without a known code. */
    const error = { code: 'EDIT_INVALID_COMMAND', message: 'run names "x", which is not exported' }
    expect(behaviourErrorText(error, 'zh')).toMatch(HAN)
    expect(behaviourErrorText(error, 'zh')).toContain('run names "x"')
  })
})
