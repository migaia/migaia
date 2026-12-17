/**
 * Source-structure contract checker (`framework/check-structure.ts`): Enforces repository source
 * hygiene across `.ts`/`.tsx` files:
 *
 * - Max 300 code lines per file (excluding blank lines, comment-only lines, and
 *   closing-punctuation-only lines);
 * - Max 150 code lines per function/method (via oxc-parser AST spans);
 * - Max 1 top-level React component per `.tsx` file (uppercase function/const returning JSX or
 *   wrapped in `memo`/`forwardRef`).
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { parseSync } from 'oxc-parser'
import { checkFrameworkImports } from './check-imports.ts'
import type { IProjectAliases } from './project-aliases.ts'
import { HostErrorCode } from './error-code.ts'
import type { IFinding } from './check.ts'
import { hostErrorText } from './text.ts'

/** Maximum code lines allowed per `.ts`/`.tsx` file. */
export const MAX_FILE_CODE_LINES = 300
/** Maximum code lines allowed per function or method. */
export const MAX_FUNCTION_CODE_LINES = 150
/** Directories skipped during recursive source structure scans. */
const SKIP_DIRS = new Set(['node_modules', '.generated', 'dist', 'dist-handwritten', '.git'])
/** Lines containing only closing brackets, parentheses, commas, or semicolons. */
const CLOSING_PUNCT_ONLY = /^[\s})\],;]+$/
/** React component wrapper callees recognized on top-level uppercase declarations. */
const COMPONENT_WRAPPERS = new Set(['memo', 'forwardRef'])
/** React component base classes recognized on top-level uppercase class declarations. */
const COMPONENT_BASES = new Set(['Component', 'PureComponent'])

/** Per-file structure metrics returned by `measureFileStructure`. */
export type IFileStructureMetrics = {
  readonly file: string
  readonly codeLines: number
  readonly maxFunctionLines: number
  readonly maxFunctionName?: string
  readonly components: readonly string[]
}

/**
 * Classifies every 0-based line of `source` as code (`true`) or non-code (`false`). Excludes blank
 * lines, single-line and multi-line comment-only lines, and closing-punctuation-only lines.
 */
export function classifyCodeLines(source: string): readonly boolean[] {
  /** Raw lines split on LF/CRLF. */
  const lines = source.split(/\r?\n/)
  /** Parallel boolean flags marking code lines. */
  const isCode: boolean[] = []
  /** Tracks active multi-line block comment state across lines. */
  let inBlock = false

  for (const raw of lines) {
    /** Trimmed line content for classification. */
    const trimmed = raw.trim()
    if (trimmed.length === 0) {
      isCode.push(false)
      continue
    }
    if (inBlock) {
      /** End marker offset inside the current block comment line. */
      const endIdx = trimmed.indexOf('*/')
      if (endIdx < 0) {
        isCode.push(false)
        continue
      }
      inBlock = false
      /** Trailing code after closing block comment token. */
      const after = trimmed.slice(endIdx + 2).trim()
      isCode.push(after.length > 0 && !after.startsWith('//') && !CLOSING_PUNCT_ONLY.test(after))
      continue
    }
    if (trimmed.startsWith('//')) {
      isCode.push(false)
      continue
    }
    if (trimmed.startsWith('/*')) {
      /** Closing marker on the same line, if single-line block comment. */
      const endIdx = trimmed.indexOf('*/', 2)
      if (endIdx < 0) {
        inBlock = true
        isCode.push(false)
        continue
      }
      /** Trailing text after single-line block comment. */
      const after = trimmed.slice(endIdx + 2).trim()
      isCode.push(after.length > 0 && !after.startsWith('//') && !CLOSING_PUNCT_ONLY.test(after))
      continue
    }
    if (
      trimmed.startsWith('*') &&
      (trimmed.length === 1 || trimmed[1] === ' ' || trimmed[1] === '/')
    ) {
      isCode.push(false)
      continue
    }
    if (CLOSING_PUNCT_ONLY.test(trimmed)) {
      isCode.push(false)
      continue
    }
    isCode.push(true)
  }
  return isCode
}

/** Counts non-blank, non-comment, non-closing-punctuation code lines in `source`. */
export function countCodeLines(source: string): number {
  /** Per-line code flags. */
  const flags = classifyCodeLines(source)
  /** Total code lines counted. */
  let total = 0
  for (const flag of flags) if (flag) total += 1
  return total
}

/**
 * Builds a prefix-sum array of code-line counts and line-start byte offsets for O(log L) span
 * queries.
 */
function buildLineIndex(
  source: string,
  flags: readonly boolean[]
): {
  readonly lineStarts: readonly number[]
  readonly prefix: readonly number[]
} {
  /** Character offset where each 0-based line begins. */
  const lineStarts: number[] = [0]
  for (let i = 0; i < source.length; i += 1) {
    if (source.charCodeAt(i) === 10) lineStarts.push(i + 1)
  }
  /** Exclusive prefix sums over `flags`. */
  const prefix: number[] = Array.from({ length: flags.length + 1 }, () => 0)
  prefix[0] = 0
  for (let i = 0; i < flags.length; i += 1) {
    prefix[i + 1] = prefix[i] + (flags[i] ? 1 : 0)
  }
  return { lineStarts, prefix }
}

/** Finds the 0-based line number of character offset `pos` via binary search in O(log L). */
function lineOfOffset(lineStarts: readonly number[], pos: number): number {
  /** Binary search lower bound. */
  let lo = 0
  /** Binary search upper bound. */
  let hi = lineStarts.length - 1
  while (lo < hi) {
    /** Midpoint candidate line index. */
    const mid = (lo + hi + 1) >> 1
    if (lineStarts[mid] <= pos) lo = mid
    else hi = mid - 1
  }
  return lo
}

/** Unwraps `as`/`satisfies`/parenthesized expressions. */
function unwrapNode(node: any): any {
  /** Current AST cursor. */
  let cur = node
  while (
    cur?.type === 'TSAsExpression' ||
    cur?.type === 'TSSatisfiesExpression' ||
    cur?.type === 'TSNonNullExpression' ||
    cur?.type === 'ParenthesizedExpression'
  ) {
    cur = cur.expression
  }
  return cur
}

/**
 * True when `node` contains a `JSXElement` or `JSXFragment` in a return position (or concise arrow
 * body).
 */
function returnsJsx(node: any): boolean {
  if (node === null || typeof node !== 'object') return false
  if (node.type === 'JSXElement' || node.type === 'JSXFragment') return true
  if (
    node.type === 'FunctionDeclaration' ||
    node.type === 'FunctionExpression' ||
    node.type === 'ArrowFunctionExpression'
  ) {
    if (node.body?.type !== 'BlockStatement') return returnsJsx(node.body)
    return blockReturnsJsx(node.body)
  }
  return false
}

/**
 * Scans a block statement for any return statement yielding JSX (without crossing into nested
 * functions).
 */
function blockReturnsJsx(node: any): boolean {
  if (node === null || typeof node !== 'object') return false
  if (
    node.type === 'FunctionDeclaration' ||
    node.type === 'FunctionExpression' ||
    node.type === 'ArrowFunctionExpression'
  ) {
    return false
  }
  if (node.type === 'ReturnStatement') return exprContainsJsx(node.argument)
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) {
      for (const item of value) if (blockReturnsJsx(item)) return true
    } else if (value && typeof value === 'object') {
      if (blockReturnsJsx(value)) return true
    }
  }
  return false
}

/** True when an expression directly evaluates to JSX (including ternaries, logical ops, parens). */
function exprContainsJsx(node: any): boolean {
  if (node === null || typeof node !== 'object') return false
  if (node.type === 'JSXElement' || node.type === 'JSXFragment') return true
  if (
    node.type === 'FunctionDeclaration' ||
    node.type === 'FunctionExpression' ||
    node.type === 'ArrowFunctionExpression'
  ) {
    return false
  }
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) {
      for (const item of value) if (exprContainsJsx(item)) return true
    } else if (value && typeof value === 'object') {
      if (exprContainsJsx(value)) return true
    }
  }
  return false
}

/**
 * True when a CallExpression is `memo(...)`, `React.memo(...)`, `forwardRef(...)`, or
 * `React.forwardRef(...)`.
 */
function isComponentWrapperCall(node: any): boolean {
  /** Unwrapped candidate call node. */
  const cur = unwrapNode(node)
  if (cur?.type !== 'CallExpression') return false
  /** Callee node of the call expression. */
  const callee = cur.callee
  if (callee?.type === 'Identifier' && COMPONENT_WRAPPERS.has(callee.name)) return true
  if (
    callee?.type === 'MemberExpression' &&
    !callee.computed &&
    callee.property?.type === 'Identifier' &&
    COMPONENT_WRAPPERS.has(callee.property.name)
  ) {
    return true
  }
  return false
}

/** True when a top-level class extends `Component` or `PureComponent`. */
function isReactClassComponent(decl: any): boolean {
  /** Superclass AST node. */
  const sup = decl?.superClass
  if (!sup) return false
  if (sup.type === 'Identifier' && COMPONENT_BASES.has(sup.name)) return true
  if (sup.type === 'MemberExpression' && !sup.computed && sup.property?.type === 'Identifier') {
    return COMPONENT_BASES.has(sup.property.name)
  }
  return false
}

/** Collects names of top-level React components declared in a `.tsx` program. */
function collectTopLevelComponents(program: any): readonly string[] {
  /** Component names in declaration order. */
  const found: string[] = []
  for (const stmt of program.body ?? []) {
    /** Unwrapped declaration inside `export` or top-level statement. */
    const decl =
      stmt.type === 'ExportNamedDeclaration' || stmt.type === 'ExportDefaultDeclaration'
        ? stmt.declaration
        : stmt
    if (!decl) continue
    if (decl.type === 'FunctionDeclaration') {
      /** Component identifier name (or `'default'` for anonymous default export). */
      const name: string =
        decl.id?.name ?? (stmt.type === 'ExportDefaultDeclaration' ? 'DefaultExport' : '')
      if (/^[A-Z]/.test(name) && returnsJsx(decl)) found.push(name)
    } else if (decl.type === 'ClassDeclaration') {
      const name: string = decl.id?.name ?? ''
      if (/^[A-Z]/.test(name) && isReactClassComponent(decl)) found.push(name)
    } else if (decl.type === 'VariableDeclaration') {
      for (const v of decl.declarations ?? []) {
        if (v.id?.type !== 'Identifier') continue
        const name: string = v.id.name
        if (!/^[A-Z]/.test(name)) continue
        /** Unwrapped initializer expression. */
        const init = unwrapNode(v.init)
        if (isComponentWrapperCall(init) || returnsJsx(init)) found.push(name)
      }
    }
  }
  return found
}

/** Walks AST nodes to record functions exceeding `MAX_FUNCTION_CODE_LINES` and the longest function. */
function walkFunctions(
  node: any,
  lineStarts: readonly number[],
  prefix: readonly number[],
  oversized: { readonly name: string; readonly lines: number }[],
  best: { lines: number; name?: string },
  inheritedName?: string
): void {
  if (node === null || typeof node !== 'object') return
  /** Candidate function name resolved from declaration, method, or parent variable/property. */
  let fnName = inheritedName
  if (node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression') {
    fnName = node.id?.name ?? inheritedName ?? '<anonymous>'
  } else if (node.type === 'ArrowFunctionExpression') {
    fnName = inheritedName ?? '<arrow>'
  }

  if (
    (node.type === 'FunctionDeclaration' ||
      node.type === 'FunctionExpression' ||
      node.type === 'ArrowFunctionExpression') &&
    typeof node.start === 'number' &&
    typeof node.end === 'number'
  ) {
    /** Start 0-based line of the function span. */
    const startLine = lineOfOffset(lineStarts, node.start)
    /** End 0-based line of the function span. */
    const endLine = lineOfOffset(lineStarts, Math.max(node.start, node.end - 1))
    /** Code lines inside `[startLine, endLine]`. */
    const fnLines = prefix[endLine + 1] - prefix[startLine]
    if (fnLines > best.lines) {
      best.lines = fnLines
      best.name = fnName
    }
    if (fnLines > MAX_FUNCTION_CODE_LINES) {
      oversized.push({ name: fnName ?? '<anonymous>', lines: fnLines })
    }
  }

  if (node.type === 'VariableDeclarator' && node.id?.type === 'Identifier' && node.init) {
    walkFunctions(node.init, lineStarts, prefix, oversized, best, node.id.name)
    return
  }
  if (
    (node.type === 'MethodDefinition' ||
      node.type === 'PropertyDefinition' ||
      node.type === 'Property') &&
    node.value
  ) {
    /** Member key name for diagnostics. */
    const keyName =
      node.key?.type === 'Identifier'
        ? node.key.name
        : node.key?.type === 'PrivateIdentifier'
          ? `#${node.key.name}`
          : undefined
    walkFunctions(node.value, lineStarts, prefix, oversized, best, keyName)
    return
  }

  for (const [k, value] of Object.entries(node)) {
    if (k === 'start' || k === 'end' || k === 'loc' || k === 'type') continue
    if (Array.isArray(value)) {
      for (const item of value) walkFunctions(item, lineStarts, prefix, oversized, best)
    } else if (value && typeof value === 'object') {
      walkFunctions(value, lineStarts, prefix, oversized, best)
    }
  }
}

/** Measures code lines, longest function, and top-level React components of one `.ts`/`.tsx` file. */
export function measureFileStructure(file: string): {
  readonly metrics: IFileStructureMetrics
  readonly oversizedFunctions: readonly { readonly name: string; readonly lines: number }[]
  readonly program?: any
  readonly parseError?: string
} {
  /** UTF-8 file text. */
  const source = readFileSync(file, 'utf8')
  /** Per-line code classification flags. */
  const flags = classifyCodeLines(source)
  const { lineStarts, prefix } = buildLineIndex(source, flags)
  /** Total code lines in the file. */
  const codeLines = prefix[flags.length]
  const { program, errors } = parseSync(file, source)
  if (errors.length > 0) {
    return {
      metrics: { file, codeLines, maxFunctionLines: 0, components: [] },
      oversizedFunctions: [],
      parseError: errors[0].message
    }
  }
  /** Functions exceeding `MAX_FUNCTION_CODE_LINES`. */
  const oversizedFunctions: { readonly name: string; readonly lines: number }[] = []
  /** Longest function tracker for summary reporting. */
  const best: { lines: number; name?: string } = { lines: 0 }
  walkFunctions(program, lineStarts, prefix, oversizedFunctions, best)
  /** Top-level React component names (only checked for `.tsx`). */
  const components = file.endsWith('.tsx') ? collectTopLevelComponents(program) : []
  return {
    metrics: {
      file,
      codeLines,
      maxFunctionLines: best.lines,
      maxFunctionName: best.name,
      components
    },
    oversizedFunctions,
    program
  }
}

/**
 * Recursively collects `.ts` and `.tsx` source files under `dir`, skipping generated/build
 * directories.
 */
function collectSourceFiles(dir: string, out: string[]): void {
  if (!existsSync(dir)) return
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue
    /** Full entry path. */
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      collectSourceFiles(full, out)
    } else if ((entry.endsWith('.ts') || entry.endsWith('.tsx')) && !entry.endsWith('.d.ts')) {
      out.push(full)
    }
  }
}

/**
 * Checks every `.ts`/`.tsx` file under `roots` against the source-size and one-component-per-`.tsx`
 * rules. Returns coded `IFinding[]` diagnostics ready for `bun run check`. Imports through the
 * tsconfig path `aliases` are judged by the file they name.
 */
export function checkSourceStructure(
  roots: readonly string[],
  baseDir: string,
  aliases?: IProjectAliases
): IFinding[] {
  /** Discovered source files to inspect. */
  const files: string[] = []
  for (const root of roots) collectSourceFiles(root, files)
  /** Collected structure findings. */
  const findings: IFinding[] = []

  for (const file of files) {
    /** Display path relative to workspace root. */
    const rel = relative(baseDir, file)
    const { metrics, oversizedFunctions, program, parseError } = measureFileStructure(file)
    if (parseError !== undefined) {
      findings.push({
        level: 'error',
        path: rel,
        message: `[${HostErrorCode.PARSE_FAILED}] parse error: ${parseError}`
      })
      continue
    }
    checkFrameworkImports(file, rel, program, baseDir, findings, aliases)
    if (metrics.codeLines > MAX_FILE_CODE_LINES) {
      findings.push({
        level: 'error',
        path: rel,
        message: `[${HostErrorCode.FILE_TOO_LONG}] ${hostErrorText.fileTooLong(metrics.codeLines, MAX_FILE_CODE_LINES)}`
      })
    }
    for (const fn of oversizedFunctions) {
      findings.push({
        level: 'error',
        path: rel,
        message: `[${HostErrorCode.FUNCTION_TOO_LONG}] ${hostErrorText.functionTooLong(fn.name, fn.lines, MAX_FUNCTION_CODE_LINES)}`
      })
    }
    if (file.endsWith('.tsx') && metrics.components.length > 1) {
      findings.push({
        level: 'error',
        path: rel,
        message: `[${HostErrorCode.TOO_MANY_COMPONENTS}] ${hostErrorText.tooManyComponents(metrics.components)}`
      })
    }
  }
  return findings
}
