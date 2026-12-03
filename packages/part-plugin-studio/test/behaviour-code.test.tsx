/**
 * Inline behaviour code panel: shows one unit's source in a textarea with a line-number gutter, its
 * project-relative path, its generated context type and a VS Code link; Tab indents by two spaces;
 * a refused save is shown in the UI language with its line.
 */
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { behaviourErrorText, insertIndent, StudioBehaviourCodePanel } from '../src/runtime-entry.ts'

/** Han script, the mark of a Chinese text. */
const HAN = /\p{Script=Han}/u

/** Source shown in the panel. */
const SOURCE = "import x from 'y'\n\nexport async function load() {\n  return 1\n}\n"

describe('StudioBehaviourCodePanel', () => {
  it('renders the source, path, context type, VS Code link and a gutter line per line', () => {
    const html = renderToStaticMarkup(
      <StudioBehaviourCodePanel
        locale="zh"
        unitKind="effect"
        unitId="load-orders"
        unitLabel="加载订单列表"
        path="effects/load-orders.ts"
        source={SOURCE}
        types={'{ readonly stores: { readonly "orders": IStoreHandle<IOrders> } }'}
        sourceUrl="vscode://file/p/effects/load-orders.ts:16"
      />
    )
    for (const id of [
      'behaviour-code',
      'behaviour-code-path',
      'behaviour-code-types',
      'behaviour-open-vscode',
      'behaviour-code-editor',
      'behaviour-code-save',
      'behaviour-code-revert'
    ])
      expect(html, id).toContain(`data-testid="${id}"`)
    expect(html).toContain('effects/load-orders.ts')
    expect(html).toContain('href="vscode://file/p/effects/load-orders.ts:16"')
    expect(html).toContain('aria-label="加载订单列表"')
    expect(html).toContain('&quot;orders&quot;')
    /** Line numbers in the gutter. */
    const lines = [...html.matchAll(/data-line="(\d+)"/g)].map((m) => Number(m[1]))
    expect(lines).toEqual([1, 2, 3, 4, 5, 6])
    expect(html).not.toContain('data-testid="behaviour-code-error"')
  })

  it('shows a refused save in the UI language with its line', () => {
    const html = renderToStaticMarkup(
      <StudioBehaviourCodePanel
        locale="zh"
        unitKind="effect"
        unitId="load-orders"
        path="effects/load-orders.ts"
        source={SOURCE}
        error={{ code: 'PARSE_FAILED', message: 'x.ts: Unexpected token (line 3, column 31)' }}
      />
    )
    expect(html).toContain('data-testid="behaviour-code-error"')
    expect(html).toMatch(/第 3 行/)
  })

  it('shows no error once revert clears it to null', () => {
    const html = renderToStaticMarkup(
      <StudioBehaviourCodePanel
        locale="zh"
        unitKind="effect"
        unitId="load-orders"
        source={SOURCE}
        error={null}
      />
    )
    expect(html).not.toContain('data-testid="behaviour-code-error"')
  })

  it('cannot save while no source is loaded', () => {
    const html = renderToStaticMarkup(
      <StudioBehaviourCodePanel
        locale="en"
        unitKind="effect"
        unitId="load-orders"
        error={{ code: 'EDIT_TARGET_NOT_FOUND', message: 'effect "load-orders" not found' }}
      />
    )
    /** Save button markup. */
    const save = /<button[^>]*data-testid="behaviour-code-save"[^>]*>/.exec(html)?.[0] ?? ''
    expect(save).toMatch(/\sdisabled=""/)
    expect(html).toContain('data-testid="behaviour-code-error"')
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
