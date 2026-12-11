import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  checkSourceStructure,
  classifyCodeLines,
  countCodeLines,
  MAX_FILE_CODE_LINES,
  MAX_FUNCTION_CODE_LINES,
  measureFileStructure
} from '../src/check-structure.ts'
import { HostErrorCode } from '../src/error-code.ts'

/** Temporary workspace roots removed after each test. */
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Creates a temp workspace holding `files` (relative path to text) and returns its root. */
function workspace(files: Readonly<Record<string, string>>): string {
  /** Fresh workspace root. */
  const root = mkdtempSync(join(tmpdir(), 'part-structure-'))
  temps.push(root)
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  return root
}

/** Source of a function named `name` whose body has `count` code lines. */
function longFunction(name: string, count: number): string {
  /** Body statements, one code line each. */
  const body: string[] = []
  for (let i = 0; i < count; i += 1) body.push(`  const v${i} = ${i}`)
  return `export function ${name}() {\n${body.join('\n')}\n}\n`
}

describe('classifyCodeLines', () => {
  it('skips blank, comment-only and closing-punctuation lines and keeps code after comments', () => {
    /** Mixed source covering each line class. */
    const source = [
      'const a = 1',
      '',
      '// line comment',
      '/* one-line block */',
      '/* block */ const b = 2',
      '/* block */ // trailing',
      '/*',
      ' * doc line',
      ' */',
      '/* open',
      'still comment',
      'end */ const c = 3',
      '/* open',
      'end */',
      '*',
      'const d = 4'
    ].join('\r\n')
    expect(classifyCodeLines(source)).toEqual([
      true,
      false,
      false,
      false,
      true,
      false,
      false,
      false,
      false,
      false,
      false,
      true,
      false,
      false,
      false,
      true
    ])
    expect(countCodeLines(source)).toBe(4)
  })

  it('does not count lines holding only closing brackets', () => {
    expect(
      countCodeLines(
        ['function f() {', '  run()', '}', 'g(() => {', '  run()', '})', 'h([', '  1', ']);'].join(
          '\n'
        )
      )
    ).toBe(6)
  })

  it('treats a line starting with * followed by code as code', () => {
    expect(classifyCodeLines('*x = 1')).toEqual([true])
  })
})

describe('measureFileStructure', () => {
  it('reports code lines, the longest function name and oversized functions', () => {
    /** Workspace with one oversized and several named functions. */
    const root = workspace({
      'src/big.ts': [
        longFunction('huge', MAX_FUNCTION_CODE_LINES + 1),
        'export const arrow = () => {\n  return 1\n}',
        'export const anon = function () { return 2 }',
        'export const named = function inner() { return 3 }',
        'class Box {\n  method() { return 4 }\n  #hidden = () => 5;\n  ["computed"]() { return 6 }\n}',
        'const obj = { prop: () => 7 }',
        'export default function () { return 8 }',
        '[1].map(() => 9)'
      ].join('\n')
    })
    /** Measurement of the file. */
    const result = measureFileStructure(join(root, 'src/big.ts'))
    expect(result.parseError).toBeUndefined()
    expect(result.metrics.maxFunctionName).toBe('huge')
    expect(result.metrics.maxFunctionLines).toBeGreaterThan(MAX_FUNCTION_CODE_LINES)
    expect(result.oversizedFunctions.map((f) => f.name)).toEqual(['huge'])
    // `.ts` files never collect components.
    expect(result.metrics.components).toEqual([])
  })

  it('returns the first parse error without metrics for functions', () => {
    /** Workspace with a syntax error. */
    const root = workspace({ 'src/bad.ts': 'const = ;\n' })
    /** Measurement of the broken file. */
    const result = measureFileStructure(join(root, 'src/bad.ts'))
    expect(typeof result.parseError).toBe('string')
    expect(result.metrics.maxFunctionLines).toBe(0)
    expect(result.oversizedFunctions).toEqual([])
  })

  it('collects every top-level React component shape in a .tsx file', () => {
    /** Workspace with one component of each recognized shape plus non-components. */
    const root = workspace({
      'src/many.tsx': [
        `import React, { Component, memo, forwardRef, PureComponent } from 'react'`,
        'export function Alpha() { return <div /> }',
        'function Beta() { if (Math.random()) { return cond ? <span /> : null } return null }',
        'export const Gamma = () => <p />',
        'const Delta = memo(() => null)',
        'const Epsilon = React.forwardRef(() => null)',
        'const Zeta = (forwardRef(() => null) as any)',
        'class Eta extends Component {}',
        'class Theta extends React.PureComponent {}',
        'export default function () { return <>x</> }',
        'function lower() { return <div /> }',
        'function Plain() { return 1 }',
        'function Nested() { const f = () => <div />; return f }',
        'class Other extends Base {}',
        'class NoBase {}',
        'class Computed extends React["Component"] {}',
        'const Value = 5',
        'const { Destructured } = obj',
        'const Wrapped = other(() => null)',
        'const Member = React["memo"](() => null)',
        'export { lower }'
      ].join('\n')
    })
    /** Measurement of the TSX file. */
    const result = measureFileStructure(join(root, 'src/many.tsx'))
    expect(result.metrics.components).toEqual([
      'Alpha',
      'Beta',
      'Gamma',
      'Delta',
      'Epsilon',
      'Zeta',
      'Eta',
      'Theta',
      'DefaultExport'
    ])
  })
})

describe('checkSourceStructure', () => {
  it('reports parse errors, long files, long functions and multi-component TSX files', () => {
    /** Workspace covering every structure finding plus skipped entries. */
    const root = workspace({
      'src/broken.ts': 'const = ;\n',
      'src/long-file.ts': Array.from(
        { length: MAX_FILE_CODE_LINES + 1 },
        (_, i) => `export const c${i} = ${i}`
      ).join('\n'),
      'src/long-fn.ts': longFunction('tooLong', MAX_FUNCTION_CODE_LINES + 2),
      'src/two.tsx': 'export function A() { return <a /> }\nexport function B() { return <b /> }\n',
      'src/one.tsx': 'export function A() { return <a /> }\n',
      'src/types.d.ts': 'declare const x: number\n',
      'src/readme.md': '# not code\n',
      'src/node_modules/dep/index.ts': 'const = ;\n',
      'src/nested/ok.ts': 'export const ok = 1\n'
    })
    /** Findings for the workspace, plus a missing root which is skipped. */
    const findings = checkSourceStructure([join(root, 'src'), join(root, 'missing')], root)
    /** `path code` pairs for stable assertions. */
    const pairs = findings.map((f) => `${f.path} ${/^\[([A-Z_]+)\]/.exec(f.message)?.[1]}`)
    expect(pairs.sort()).toEqual([
      `src/broken.ts ${HostErrorCode.PARSE_FAILED}`,
      `src/long-file.ts ${HostErrorCode.FILE_TOO_LONG}`,
      `src/long-fn.ts ${HostErrorCode.FUNCTION_TOO_LONG}`,
      `src/two.tsx ${HostErrorCode.TOO_MANY_COMPONENTS}`
    ])
    /** The function-length finding. */
    const fn = findings.find((f) => f.path === 'src/long-fn.ts')
    expect(fn?.message).toContain(`function "tooLong" has`)
    expect(fn?.message).toContain(`(max ${MAX_FUNCTION_CODE_LINES})`)
    expect(findings.find((f) => f.path === 'src/two.tsx')?.message).toContain('(A, B)')
    expect(findings.every((f) => f.level === 'error')).toBe(true)
  })

  it('enforces the framework import boundary only under framework/', () => {
    /** Workspace with framework files importing allowed and forbidden modules. */
    const root = workspace({
      'framework/ok.ts': [
        `import { readFileSync } from 'node:fs'`,
        `import React from 'react'`,
        `import { createRoot } from 'react-dom/client'`,
        `import { x } from './local.ts'`,
        `export * from './local.ts'`,
        `export { y } from '@migaia/part-runtime'`,
        `export const load = () => import('./local.ts')`,
        `export const dyn = (p: string) => import(p)`
      ].join('\n'),
      'framework/local.ts': 'export const x = 1\nexport const y = 2\n',
      'framework/vite-plugin.ts': `import type { Plugin } from 'vite'\nexport type P = Plugin\n`,
      'framework/bad.ts': [
        `import lodash from 'lodash'`,
        `import type { Plugin } from 'vite'`,
        `import { z } from '../plugins/z.ts'`,
        `export * from '../outside.ts'`,
        `export type { T } from 'left-pad'`,
        `export const late = () => import('zod')`
      ].join('\n'),
      'app/free.ts': `import lodash from 'lodash'\nexport default lodash\n`
    })
    /** Findings across framework and app sources. */
    const findings = checkSourceStructure([join(root, 'framework'), join(root, 'app')], root)
    /** Forbidden specifiers reported, in file order. */
    const forbidden = findings
      .filter((f) => f.message.startsWith(`[${HostErrorCode.FRAMEWORK_IMPORT_FORBIDDEN}]`))
      .map((f) => `${f.path} ${/cannot import "([^"]+)"/.exec(f.message)?.[1]}`)
    expect(forbidden).toEqual([
      'framework/bad.ts lodash',
      'framework/bad.ts vite',
      'framework/bad.ts ../plugins/z.ts',
      'framework/bad.ts ../outside.ts',
      'framework/bad.ts left-pad',
      'framework/bad.ts zod'
    ])
    expect(findings).toHaveLength(forbidden.length)
  })
})
