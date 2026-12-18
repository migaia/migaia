/**
 * Metadata-first discipline checker (`@migaia/part-host`):
 *
 * Enforces the mechanical rules that keep apps composed in metadata from fine-grained, i18n-clean,
 * network-free parts:
 *
 * - `APP_PART_COMPOSES`: app part may render only intrinsic DOM elements + at most 1 library
 *   component in JSX;
 * - `APP_PART_STATE`: `useState`, `useReducer`, `useEffect`, `useLayoutEffect` forbidden in app
 *   parts;
 * - `APP_PART_TOO_LARGE`: app part exceeding 60 code lines OR 12 JSX elements;
 * - `APP_HELPER_UI`: any JSX in `helpers/` or `hooks/`, or any helper exceeding 80 code lines;
 * - `APP_PART_TEXT`: app part calling a message function (`tConsole`, `t`, etc.) or rendering literal
 *   user-facing text, or page JSON with literal user-facing string props;
 * - `PAGE_TOO_COARSE`: route page whose JSON tree collapses (even through layout/shell wrappers) to a
 *   single coarse app part, or references an oversized app part;
 * - `PART_FETCHES`: `fetch`, `httpRequest`, or direct resource call inside a part;
 * - `APP_HANDWRITTEN_UI`: TSX/CSS under `<appRoot>/src` outside declared bootstrap files, or inline
 *   GLSL inside app parts;
 * - `MESSAGE_KEY_MISSING` / `MESSAGE_KEY_UNUSED`: balanced `zh`/`en` catalogs with zero dead keys.
 */
import { childNodesOf } from './page-tree.ts'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { parseSync } from 'oxc-parser'
import { resolveProjectBootConfig } from './boot-resolve.ts'
import type { IFinding } from './check.ts'
import { countCodeLines } from './check-structure.ts'
import { HostErrorCode } from './error-code.ts'
import { resolvePartId, type IPage, type IPageNode, type IProject, type IUnit } from './scan.ts'
import { checkProjectStyles } from './style-units.ts'
import { hostErrorText } from './text.ts'

/** Maximum non-blank, non-comment code lines allowed for a single app part file. */
export const MAX_PART_CODE_LINES = 60

/** Maximum JSX opening elements allowed inside a single app part file. */
export const MAX_PART_JSX_ELEMENTS = 12

/** Maximum non-blank, non-comment code lines allowed for a pure data helper file. */
export const MAX_HELPER_CODE_LINES = 80

/** Maximum non-blank, non-comment code lines allowed for a project effect or derive file. */
export const MAX_UNIT_CODE_LINES = 150

/**
 * Most nodes a page or fragment may hold itself; nodes of the fragments it uses do not count. It is
 * the page size of an agent's default read, so one read returns a whole unit.
 */
export const MAX_TREE_NODES = 25

/** Identifier / property names indicating a string action dispatcher in an effect. */
const ACTION_DISPATCH_NAME = /^(?:action|actionName|actionType|cmd|command)$/i

/** Options controlling `checkMetadataDiscipline`. */
export type IMetadataDisciplineOptions = {
  /**
   * When `true`, enforces all strict metadata-first checks as errors. When `false`, only
   * `PART_FETCHES` and `MESSAGE_KEY_MISSING` run.
   */
  readonly strict?: boolean
  /** Optional app root directory containing `src/` for `APP_HANDWRITTEN_UI` checks. */
  readonly appRoot?: string
  /** Optional extra directories (e.g. plugin part dirs) scanned for `LOCALE_TERNARY_TEXT`. */
  readonly extraLocaleCheckDirs?: readonly string[]
}

/** React state/effect hooks forbidden inside app parts (`APP_PART_STATE`). */
const FORBIDDEN_PART_HOOKS: ReadonlySet<string> = new Set([
  'useState',
  'useReducer',
  'useEffect',
  'useLayoutEffect'
])

/** Message-lookup function names forbidden inside app parts (`APP_PART_TEXT`). */
const MESSAGE_FN_PATTERN =
  /^(?:t|tConsole|tStudio|resolveCatalogMessage|formatMessage|localizeCatalogError)$/

/** JSX attribute names whose literal string values are user-facing copy (must use `$t` / props). */
export const USER_FACING_ATTRS: ReadonlySet<string> = new Set([
  'label',
  'title',
  'placeholder',
  'aria-label',
  'alt',
  'description',
  'lead',
  'message',
  'emptyText',
  'emptyTitle',
  'emptyDescription',
  'heading',
  'subtitle',
  'actionLabel',
  'confirmLabel',
  'cancelLabel',
  'ariaLabel'
])

/** Page JSON prop names whose plain string values are user-facing copy (must use `$t` / bindings). */
const USER_FACING_PAGE_PROPS: ReadonlySet<string> = new Set([
  'title',
  'label',
  'placeholder',
  'description',
  'subtitle',
  'heading',
  'lead',
  'message',
  'emptyTitle',
  'emptyDescription',
  'ariaLabel',
  'actionLabel',
  'confirmLabel',
  'cancelLabel',
  'text'
])

/** Inline GLSL markers disallowed inside app parts (must use `part-plugin-graphics` materials). */
const INLINE_GLSL_PATTERN =
  /\b(?:gl_Position|gl_FragColor)\b|precision\s+(?:lowp|mediump|highp)\s+float/

/** Directories skipped while scanning `<appRoot>/src` for hand-written UI files. */
const SKIP_APP_SRC_DIRS: ReadonlySet<string> = new Set(['generated', 'node_modules', 'dist'])

/** Allowed bootstrap file paths relative to `<appRoot>/src`. */
const ALLOWED_BOOTSTRAP_SRC: ReadonlySet<string> = new Set([
  'main.tsx',
  'client/main.tsx',
  'server.ts'
])

/** Exact `.ts` paths under `<appRoot>/src` allowed as server or bootstrap infrastructure. */
const ALLOWED_APP_SRC_TS_EXACT: ReadonlySet<string> = new Set([
  'server.ts',
  'relay.ts',
  'main.ts',
  'text.ts',
  'error-code.ts',
  'asset-url.ts',
  'forward.ts',
  'not-found.ts',
  'session.ts',
  'app-client.ts',
  'catalog-workspace.ts',
  'catalog-workspace-preview.ts',
  'edit-backup.ts',
  'edit-response.ts',
  'preview-fallback.ts',
  'stop-on-signal.ts',
  'client/router-init.ts'
])

/** Allowed relative import targets inside a thin client bootstrap entry (`src/client/main.tsx`). */
const ALLOWED_CLIENT_BOOTSTRAP_IMPORT =
  /^(?:\.\/router-init\.ts|\.\.?\/text\.ts|\.\.?\/generated\/.+)$/

/** Runtime client APIs disallowed inside a thin client bootstrap entry (`src/client/main.tsx`). */
const FORBIDDEN_BOOTSTRAP_RUNTIME_APIS: ReadonlySet<string> = new Set([
  'fetch',
  'setInterval',
  'addEventListener',
  'WebSocket',
  'EventSource'
])

/** BCP-47 locale tag literal pattern exempted from `LOCALE_TERNARY_TEXT` (e.g. `'zh-CN'`, `'en'`). */
const LOCALE_TAG_ONLY = /^(?:zh|en)(?:-[A-Za-z]{2,4})?$/i

/** Locale literals checked in `locale === 'zh' ? ... : ...` ternary expressions. */
const LOCALE_COMPARE_LITERAL = /^(?:zh|en)(?:-(?:CN|TW|HK|US|GB))?$/i

/** Canonical kebab-case CSS properties disallowed in inline `style: { ... }` metadata objects. */
const FORBIDDEN_INLINE_STYLE_PROPS: ReadonlySet<string> = new Set([
  'display',
  'grid-template-columns',
  'grid-template-rows',
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'padding-inline',
  'padding-block',
  'border',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-color',
  'box-shadow',
  'background',
  'background-color',
  'color',
  'position',
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'margin-inline',
  'margin-block',
  'gap',
  'row-gap',
  'column-gap'
])

/** Pure punctuation / whitespace / icon-separator strings exempted from `APP_PART_TEXT`. */
const NON_TEXT_ONLY = /^[\s\d.,:;!?/\\|·•›‹—–\-+*=()[\]{}<>#@%&~^`'"]+$/

/** Pattern extracting `.propName` member accesses from source files in a single O(n) pass. */
const MEMBER_PROP_PATTERN = /\.([A-Za-z_$][A-Za-z0-9_$]*)\b/g

/** Implementation jargon terms forbidden in user-facing UI copy (`UI_JARGON`). */
const UI_JARGON_TERM_PATTERN =
  /\b(?:define(?:XXX|Part|Store|Effect|Derive|Resource|Model|Theme|Messages|Errors|Layout|Helper|Hook|Context)|slug|semver|digest|sha256|kebab|ast|hmr|oxc|catalog|19\s+metadata)\b/i

/** Forbidden English UI copy phrases & internal identifiers (`UI_JARGON`). */
const UI_JARGON_EN_PATTERN =
  /\b(?:tenant|zero\s+hand\s+css|zero\s+inline\s+glsl|token-bound\s+gpu\s+shader|three-tier\s+asset\s+governance|new\s+store\s+id|rows\s+store|prop\s+name|inspect\s+unit|contentClassName|className|literal)\b|\+\s*aria\b/i

/** Forbidden Chinese implementation jargon phrases in user-facing UI copy (`UI_JARGON`). */
const UI_JARGON_ZH_TERM_PATTERN = /目录服务|工作树|零手写|19\s*类/

/** Forbidden English parentheticals inside `zh` copy (e.g. `(Model)`, `(Store)`, `(Ship)`). */
const UI_JARGON_ZH_PAREN_PATTERN = /\(\s*[A-Za-z][A-Za-z0-9_ -]*\s*\)/

/** Forbidden `partom` brand/CLI identifier outside explicit CLI command help keys. */
const UI_JARGON_PARTOM_PATTERN = /\bpartom\b/i

/** File extensions and filesystem/config paths forbidden inside user-facing copy. */
const UI_JARGON_FILE_PATH_PATTERN =
  /(?:^|[\s(`'"/\\])[^\s"'`]*\.(?:tsx?|json|ya?ml|css)\b|\.\.?\/|\.partom\/|\\[a-z0-9_.-]+/i

/** Glob brace patterns such as `{ts,json,yaml}` forbidden inside user-facing copy. */
const UI_JARGON_GLOB_PATTERN = /\{[a-z0-9_.-]+,[a-z0-9_,.\s-]+\}/i

/** Message key suffix/segment identifying explicit CLI command help snippets. */
const CLI_HELP_KEY_PATTERN = /(?:cli|cmd|command|linkCmd|linkCommand)/i

/** Bare product/brand names explicitly allowed in `zh` user-facing copy. */
const ZH_ALLOWED_BRAND_NAMES: ReadonlySet<string> = new Set([
  'react',
  'agent',
  'demo',
  'acme',
  'tianshu',
  'tanstack'
])

/**
 * Checks a single user-facing copy string for implementation jargon, file paths/globs, or
 * untranslated English words in `zh` copy. Returns a short reason string or `undefined` when
 * clean.
 */
function findUiJargonIssue(
  rawText: string,
  locale: string | undefined,
  isCliHelpKey: boolean
): string | undefined {
  const termMatch = UI_JARGON_TERM_PATTERN.exec(rawText)
  if (termMatch !== null) return `forbidden term "${termMatch[0]}"`
  const enMatch = UI_JARGON_EN_PATTERN.exec(rawText)
  if (enMatch !== null) return `forbidden phrase "${enMatch[0]}"`
  const zhTermMatch = UI_JARGON_ZH_TERM_PATTERN.exec(rawText)
  if (zhTermMatch !== null) return `forbidden term "${zhTermMatch[0]}"`
  if (!isCliHelpKey && UI_JARGON_PARTOM_PATTERN.test(rawText)) {
    return 'forbidden term "partom" outside CLI help copy'
  }
  const isZh = locale === 'zh' || (locale === undefined && /\p{Script=Han}/u.test(rawText))
  if (isZh && rawText.includes('租户')) {
    return 'use "组织" instead of "租户" in zh copy'
  }
  const globMatch = UI_JARGON_GLOB_PATTERN.exec(rawText)
  if (globMatch !== null) return `glob braces "${globMatch[0]}"`
  if (!isCliHelpKey) {
    const pathMatch = UI_JARGON_FILE_PATH_PATTERN.exec(rawText)
    if (pathMatch !== null) return `file/config path "${pathMatch[0].trim()}"`
  }
  if (isZh && !isCliHelpKey) {
    const parenMatch = UI_JARGON_ZH_PAREN_PATTERN.exec(rawText)
    if (parenMatch !== null) return `English parenthetical "${parenMatch[0]}" in zh copy`
    const stripped = rawText.replace(/\{[A-Za-z0-9_.]+\}/g, ' ')
    const wordRe = /\b[A-Za-z][A-Za-z0-9]*\b/g
    let m = wordRe.exec(stripped)
    while (m !== null) {
      const word = m[0]
      if (word.length > 3 && !ZH_ALLOWED_BRAND_NAMES.has(word.toLowerCase())) {
        return `untranslated English word "${word}" in zh copy`
      }
      m = wordRe.exec(stripped)
    }
  }
  return undefined
}

/** True when `raw` looks like user-visible human text (contains letters or CJK characters). */
export function isUserFacingLiteral(raw: string): boolean {
  /** Trimmed candidate string. */
  const trimmed = raw.trim()
  if (trimmed.length === 0) return false
  if (NON_TEXT_ONLY.test(trimmed)) return false
  return /[\p{L}\p{Script=Han}]/u.test(trimmed)
}

/** Walks an AST recursively, invoking `visit` with each node and its AST parent in O(N) time. */
function walkAst(
  node: unknown,
  visit: (n: Record<string, unknown>, parent?: Record<string, unknown>) => void,
  parent?: Record<string, unknown>
): void {
  if (node === null || typeof node !== 'object') return
  const rec = node as Record<string, unknown>
  /** Nearest typed AST ancestor forwarded to child visits. */
  const nextParent = typeof rec.type === 'string' ? rec : parent
  if (typeof rec.type === 'string') visit(rec, parent)
  for (const val of Object.values(rec)) {
    if (Array.isArray(val)) {
      for (const item of val) walkAst(item, visit, nextParent)
    } else if (val !== null && typeof val === 'object') {
      walkAst(val, visit, nextParent)
    }
  }
}

/** Returns true when `unit` is a project-local part (not from a plugin or external library). */
function isProjectPart(unit: IUnit): boolean {
  return unit.kind === 'part' && unit.origin === 'project'
}

/** Extracts the component name of a JSXOpeningElement when it is a non-intrinsic component. */
function jsxComponentName(opening: Record<string, unknown>): string | undefined {
  const name = opening.name as Record<string, unknown> | undefined
  if (name === undefined) return undefined
  if (name.type === 'JSXIdentifier' && typeof name.name === 'string') {
    const raw = name.name
    if (raw === 'Fragment') return undefined
    return /^[A-Z]/.test(raw) ? raw : undefined
  }
  if (name.type === 'JSXMemberExpression') {
    const obj = name.object as Record<string, unknown> | undefined
    const prop = name.property as Record<string, unknown> | undefined
    const objName = obj?.type === 'JSXIdentifier' ? String(obj.name) : ''
    const propName = prop?.type === 'JSXIdentifier' ? String(prop.name) : ''
    if (objName === 'React' && propName === 'Fragment') return undefined
    return `${objName}.${propName}`
  }
  return undefined
}

/** Extracts callee name for `fn(...)` or `obj.fn(...)` calls. */
function callIdentifierName(callee: Record<string, unknown> | undefined): string | undefined {
  if (callee === undefined) return undefined
  if (callee.type === 'Identifier' && typeof callee.name === 'string') return callee.name
  if (callee.type === 'MemberExpression') {
    const prop = callee.property as Record<string, unknown> | undefined
    if (prop?.type === 'Identifier' && typeof prop.name === 'string') return prop.name
  }
  return undefined
}

/** Checks a single project part AST for `PART_FETCHES` (`fetch`, `httpRequest`, resource calls). */
export function checkPartFetchesAst(unit: IUnit, program: unknown, findings: IFinding[]): void {
  walkAst(program, (n) => {
    if (n.type !== 'CallExpression') return
    const callee = n.callee as Record<string, unknown> | undefined
    if (callee === undefined) return
    if (
      callee.type === 'Identifier' &&
      (callee.name === 'fetch' || callee.name === 'httpRequest')
    ) {
      findings.push({
        level: 'error',
        path: unit.path,
        code: HostErrorCode.PART_FETCHES,
        address: `part:${unit.id}`,
        message: `[${HostErrorCode.PART_FETCHES}] ${hostErrorText.partFetches(unit.id, String(callee.name))}`
      })
      return
    }
    if (callee.type === 'MemberExpression') {
      const prop = callee.property as Record<string, unknown> | undefined
      const obj = callee.object as Record<string, unknown> | undefined
      if (prop?.type === 'Identifier' && (prop.name === 'fetch' || prop.name === 'httpRequest')) {
        findings.push({
          level: 'error',
          path: unit.path,
          code: HostErrorCode.PART_FETCHES,
          address: `part:${unit.id}`,
          message: `[${HostErrorCode.PART_FETCHES}] ${hostErrorText.partFetches(unit.id, String(prop.name))}`
        })
        return
      }
      if (
        obj?.type === 'MemberExpression' &&
        (obj.object as Record<string, unknown> | undefined)?.type === 'MemberExpression'
      ) {
        const inner = obj.object as Record<string, unknown>
        const innerProp = inner.property as Record<string, unknown> | undefined
        if (innerProp?.type === 'Identifier' && innerProp.name === 'resources') {
          findings.push({
            level: 'error',
            path: unit.path,
            code: HostErrorCode.PART_FETCHES,
            address: `part:${unit.id}`,
            message: `[${HostErrorCode.PART_FETCHES}] ${hostErrorText.partFetches(unit.id, 'resources.*')}`
          })
        }
      }
    }
  })
}

/** Metrics gathered in one O(N) AST walk over an app part for strict discipline checks. */
type IAppPartAstMetrics = {
  jsxCount: number
  readonly components: Set<string>
  firstHook?: string
  firstTextSample?: string
}

/** Collects JSX count, composed components, hooks, and text ownership in one O(N) AST pass. */
function analyzeAppPartAst(unit: IUnit, program: unknown): IAppPartAstMetrics {
  /** Exported component name of this part (exempt from composition count if self-recursive). */
  const selfComponent = unit.config.kind === 'part' ? unit.config.component : undefined
  /** Accumulated AST metrics. */
  const metrics: IAppPartAstMetrics = {
    jsxCount: 0,
    components: new Set<string>()
  }
  walkAst(program, (n, parent) => {
    if (n.type === 'JSXOpeningElement') {
      metrics.jsxCount += 1
      const comp = jsxComponentName(n)
      if (comp !== undefined && comp !== selfComponent) {
        metrics.components.add(comp)
      }
      return
    }
    if (n.type === 'CallExpression') {
      const callee = n.callee as Record<string, unknown> | undefined
      const name = callIdentifierName(callee)
      if (name !== undefined && FORBIDDEN_PART_HOOKS.has(name) && metrics.firstHook === undefined) {
        metrics.firstHook = name
      }
      if (
        name !== undefined &&
        MESSAGE_FN_PATTERN.test(name) &&
        metrics.firstTextSample === undefined
      ) {
        metrics.firstTextSample = `${name}(...)`
      }
      return
    }
    if (metrics.firstTextSample !== undefined) return
    if (n.type === 'JSXText' && typeof n.value === 'string' && isUserFacingLiteral(n.value)) {
      metrics.firstTextSample = n.value.trim().slice(0, 40)
      return
    }
    if (n.type === 'JSXAttribute') {
      const nameNode = n.name as Record<string, unknown> | undefined
      const attrName = nameNode?.type === 'JSXIdentifier' ? String(nameNode.name) : ''
      if (!USER_FACING_ATTRS.has(attrName)) return
      const valNode = n.value as Record<string, unknown> | undefined
      if (
        valNode?.type === 'Literal' &&
        typeof valNode.value === 'string' &&
        isUserFacingLiteral(valNode.value)
      ) {
        metrics.firstTextSample = valNode.value.trim().slice(0, 40)
      }
      return
    }
    if (n.type === 'JSXExpressionContainer') {
      if (parent?.type === 'JSXAttribute') {
        const nameNode = parent.name as Record<string, unknown> | undefined
        const attrName = nameNode?.type === 'JSXIdentifier' ? String(nameNode.name) : ''
        if (!USER_FACING_ATTRS.has(attrName)) return
      }
      const expr = n.expression as Record<string, unknown> | undefined
      if (
        expr?.type === 'Literal' &&
        typeof expr.value === 'string' &&
        isUserFacingLiteral(expr.value)
      ) {
        metrics.firstTextSample = expr.value.trim().slice(0, 40)
      } else if (expr?.type === 'ConditionalExpression') {
        const cons = expr.consequent as Record<string, unknown> | undefined
        const alt = expr.alternate as Record<string, unknown> | undefined
        const sample =
          cons?.type === 'Literal' &&
          typeof cons.value === 'string' &&
          isUserFacingLiteral(cons.value)
            ? cons.value
            : alt?.type === 'Literal' &&
                typeof alt.value === 'string' &&
                isUserFacingLiteral(alt.value)
              ? alt.value
              : undefined
        if (sample !== undefined) metrics.firstTextSample = sample.trim().slice(0, 40)
      }
    }
  })
  return metrics
}

/** Collects project-local part ids and non-wrapper leaf counts across a page subtree. */
function inspectPageSubtree(
  project: IProject,
  node: IPageNode,
  stats: {
    totalNodes: number
    leafNodes: number
    projectParts: Set<string>
    hasFragment: boolean
  }
): void {
  stats.totalNodes += 1
  if (node.fragment !== undefined) stats.hasFragment = true
  const children = node.children ?? []
  if (children.length === 0) stats.leafNodes += 1
  if (typeof node.part === 'string' && node.part.length > 0) {
    const resolved = resolvePartId(project, node.part)
    if (resolved.status === 'found' && isProjectPart(resolved.unit)) {
      stats.projectParts.add(resolved.unit.id)
    }
  }
  for (const child of children) {
    inspectPageSubtree(project, child, stats)
  }
}

/**
 * Unwraps single-child wrapper chains (`shadcn:stack` -> `shell` -> `single-view`) to detect
 * gaming.
 */
function unwrapSingleChildChain(node: IPageNode): IPageNode {
  let cur = node
  while (cur.fragment === undefined && Array.isArray(cur.children) && cur.children.length === 1) {
    cur = cur.children[0] as IPageNode
  }
  return cur
}

/** Checks a page node subtree for literal user-facing string props (`APP_PART_TEXT` & `UI_JARGON`). */
function checkPageLiteralProps(page: IPage, node: IPageNode, findings: IFinding[]): void {
  for (const [prop, val] of Object.entries(node.props ?? {})) {
    if (!USER_FACING_PAGE_PROPS.has(prop)) continue
    if (typeof val === 'string' && isUserFacingLiteral(val)) {
      findings.push({
        level: 'error',
        path: page.path,
        code: HostErrorCode.APP_PART_TEXT,
        address: `node:${page.id}/${node.id}`,
        message: `[${HostErrorCode.APP_PART_TEXT}] ${hostErrorText.appPartText(`page "${page.id}" node "${node.id}" prop "${prop}"`, val.trim().slice(0, 40))}`
      })
      const jargon = findUiJargonIssue(val, undefined, false)
      if (jargon !== undefined) {
        findings.push({
          level: 'error',
          path: page.path,
          code: HostErrorCode.UI_JARGON,
          address: `node:${page.id}/${node.id}`,
          message: `[${HostErrorCode.UI_JARGON}] ${hostErrorText.uiJargon(`page "${page.id}" node "${node.id}" prop "${prop}"`, jargon)}`
        })
      }
    }
  }
  for (const child of childNodesOf(node)) {
    checkPageLiteralProps(page, child, findings)
  }
}

/** Checks a single page JSON for `PAGE_TOO_COARSE` (including wrapper-chain unwrapping). */
function checkPageCoarseness(
  project: IProject,
  page: IPage,
  partStats: ReadonlyMap<string, { readonly lines: number; readonly jsxCount: number }>,
  findings: IFinding[]
): void {
  /** Collected node and project-part statistics for `page`. */
  const stats = {
    totalNodes: 0,
    leafNodes: 0,
    projectParts: new Set<string>(),
    hasFragment: false
  }
  inspectPageSubtree(project, page.root, stats)
  /** Unwrapped effective leaf when the entire page is a linear single-child wrapper chain. */
  const unwrapped = unwrapSingleChildChain(page.root)
  if (!stats.hasFragment && stats.leafNodes === 1 && stats.projectParts.size > 0) {
    const resolvedLeaf =
      typeof unwrapped.part === 'string' ? resolvePartId(project, unwrapped.part) : undefined
    if (resolvedLeaf?.status === 'found' && isProjectPart(resolvedLeaf.unit)) {
      findings.push({
        level: 'error',
        path: page.path,
        code: HostErrorCode.PAGE_TOO_COARSE,
        address: `page:${page.id}`,
        message: `[${HostErrorCode.PAGE_TOO_COARSE}] ${hostErrorText.pageTooCoarse(page.id, `collapses through ${stats.totalNodes} wrapper node(s) to single app part "${resolvedLeaf.unit.id}"`)}`
      })
      return
    }
  }
  for (const partId of stats.projectParts) {
    const m = partStats.get(partId)
    if (m !== undefined && (m.lines > MAX_PART_CODE_LINES || m.jsxCount > MAX_PART_JSX_ELEMENTS)) {
      findings.push({
        level: 'error',
        path: page.path,
        code: HostErrorCode.PAGE_TOO_COARSE,
        address: `page:${page.id}`,
        message: `[${HostErrorCode.PAGE_TOO_COARSE}] ${hostErrorText.pageTooCoarse(page.id, `references oversized app part "${partId}" (${m.lines} lines, ${m.jsxCount} JSX)`)}`
      })
      return
    }
  }
}

/** Recursively checks `helpers/` and `hooks/` directories for `APP_HELPER_UI`. */
function scanHelpersAndHooksDir(
  projectRoot: string,
  dirPath: string,
  enforceLineCap: boolean,
  findings: IFinding[]
): void {
  if (!existsSync(dirPath) || !statSync(dirPath).isDirectory()) return
  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    const full = join(dirPath, entry.name)
    if (entry.isDirectory()) {
      scanHelpersAndHooksDir(projectRoot, full, enforceLineCap, findings)
      continue
    }
    if (!entry.isFile()) continue
    if (!entry.name.endsWith('.ts') && !entry.name.endsWith('.tsx')) continue
    /** Path relative to project root. */
    const rel = relative(projectRoot, full).replaceAll('\\', '/')
    /** Raw source content. */
    const source = readFileSync(full, 'utf8')
    if (entry.name.endsWith('.tsx')) {
      findings.push({
        level: 'error',
        path: rel,
        code: HostErrorCode.APP_HELPER_UI,
        message: `[${HostErrorCode.APP_HELPER_UI}] ${hostErrorText.appHelperUi(rel, 'JSX file forbidden in helpers/ or hooks/; move UI to fine-grained parts or fragments')}`
      })
      continue
    }
    const parsed = parseSync(full, source)
    let hasJsx = false
    walkAst(parsed.program, (n) => {
      if (n.type === 'JSXElement' || n.type === 'JSXFragment') hasJsx = true
    })
    if (hasJsx) {
      findings.push({
        level: 'error',
        path: rel,
        code: HostErrorCode.APP_HELPER_UI,
        message: `[${HostErrorCode.APP_HELPER_UI}] ${hostErrorText.appHelperUi(rel, 'JSX syntax forbidden in helpers/ or hooks/')}`
      })
      continue
    }
    if (enforceLineCap) {
      const lines = countCodeLines(source)
      if (lines > MAX_HELPER_CODE_LINES) {
        findings.push({
          level: 'error',
          path: rel,
          code: HostErrorCode.APP_HELPER_UI,
          message: `[${HostErrorCode.APP_HELPER_UI}] ${hostErrorText.appHelperUi(rel, `helper has ${lines} code lines (max ${MAX_HELPER_CODE_LINES})`)}`
        })
      }
    }
  }
}

/** Returns true when a `.ts` file under `<appRoot>/src` is an exact approved server/bootstrap file. */
function isAllowedAppSrcTs(relFromSrc: string): boolean {
  return ALLOWED_APP_SRC_TS_EXACT.has(relFromSrc)
}

/**
 * Checks a thin client bootstrap `.tsx` entry (`src/client/main.tsx` or `src/main.tsx`) to ensure
 * it only mounts `App` and does not import metadata helpers/resources or wire hand-written client
 * sync/fetch logic (`APP_SRC_HANDWRITTEN_LOGIC`).
 */
function checkClientBootstrapEntry(
  fullPath: string,
  relFromApp: string,
  findings: IFinding[]
): void {
  /** Raw source of the client bootstrap file. */
  const source = readFileSync(fullPath, 'utf8')
  /** Parsed AST. */
  const parsed = parseSync(fullPath, source)
  walkAst(parsed.program, (n) => {
    if (n.type === 'ImportDeclaration') {
      if (n.importKind === 'type') return
      const srcNode = n.source as Record<string, unknown> | undefined
      const spec =
        srcNode?.type === 'Literal' && typeof srcNode.value === 'string' ? srcNode.value : ''
      if (spec.length === 0) return
      if (/(?:^|\/)metadata\//.test(spec)) {
        findings.push({
          level: 'error',
          path: relFromApp,
          code: HostErrorCode.APP_SRC_HANDWRITTEN_LOGIC,
          message: `[${HostErrorCode.APP_SRC_HANDWRITTEN_LOGIC}] ${hostErrorText.appSrcHandwrittenLogic(relFromApp, `bootstrap imports metadata module "${spec}"`)}`
        })
        return
      }
      if (spec.startsWith('.') && !ALLOWED_CLIENT_BOOTSTRAP_IMPORT.test(spec)) {
        findings.push({
          level: 'error',
          path: relFromApp,
          code: HostErrorCode.APP_SRC_HANDWRITTEN_LOGIC,
          message: `[${HostErrorCode.APP_SRC_HANDWRITTEN_LOGIC}] ${hostErrorText.appSrcHandwrittenLogic(relFromApp, `bootstrap imports client module "${spec}"`)}`
        })
      }
      return
    }
    if (n.type === 'CallExpression' || n.type === 'NewExpression') {
      const name = callIdentifierName(n.callee as Record<string, unknown> | undefined)
      if (name !== undefined && FORBIDDEN_BOOTSTRAP_RUNTIME_APIS.has(name)) {
        findings.push({
          level: 'error',
          path: relFromApp,
          code: HostErrorCode.APP_SRC_HANDWRITTEN_LOGIC,
          message: `[${HostErrorCode.APP_SRC_HANDWRITTEN_LOGIC}] ${hostErrorText.appSrcHandwrittenLogic(relFromApp, `bootstrap calls "${name}"`)}`
        })
      }
    }
  })
}

/** True for metadata that only holds rules units: it describes a service, which has no client app. */
function holdsRulesOnly(project: IProject): boolean {
  if (project.pages.length > 0 || project.units.size === 0) return false
  for (const unit of project.units.values()) if (unit.config.kind !== 'rules') return false
  return true
}

/**
 * Recursively scans `<appRoot>/src` for hand-written `.tsx`/`.css` (`APP_HANDWRITTEN_UI`) and
 * hand-written client logic `.ts` modules or bootstrap wiring (`APP_SRC_HANDWRITTEN_LOGIC`).
 */
function scanAppSrcDir(
  srcRoot: string,
  currentDir: string,
  appRoot: string,
  findings: IFinding[]
): void {
  for (const entry of readdirSync(currentDir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_APP_SRC_DIRS.has(entry.name)) continue
      scanAppSrcDir(srcRoot, join(currentDir, entry.name), appRoot, findings)
      continue
    }
    if (!entry.isFile()) continue
    /** Full filesystem path to the scanned source file. */
    const fullPath = join(currentDir, entry.name)
    /** Path relative to `<appRoot>/src` using POSIX slashes. */
    const relFromSrc = relative(srcRoot, fullPath).replaceAll('\\', '/')
    /** Path relative to `<appRoot>`. */
    const relFromApp = relative(appRoot, fullPath).replaceAll('\\', '/')
    if (entry.name.endsWith('.tsx') || entry.name.endsWith('.css')) {
      if (ALLOWED_BOOTSTRAP_SRC.has(relFromSrc)) {
        if (entry.name.endsWith('.tsx')) {
          checkClientBootstrapEntry(fullPath, relFromApp, findings)
        }
        continue
      }
      findings.push({
        level: 'error',
        path: relFromApp,
        code: HostErrorCode.APP_HANDWRITTEN_UI,
        message: `[${HostErrorCode.APP_HANDWRITTEN_UI}] ${hostErrorText.appHandwrittenUi(relFromApp, 'hand-written TSX/CSS outside declared bootstrap files')}`
      })
      continue
    }
    if (entry.name.endsWith('.ts') && !isAllowedAppSrcTs(relFromSrc)) {
      findings.push({
        level: 'error',
        path: relFromApp,
        code: HostErrorCode.APP_SRC_HANDWRITTEN_LOGIC,
        message: `[${HostErrorCode.APP_SRC_HANDWRITTEN_LOGIC}] ${hostErrorText.appSrcHandwrittenLogic(relFromApp)}`
      })
    }
  }
}

/**
 * Collects the message keys a JSON value tree references: `$t` keys (raw and `<ns>:`-stripped), and
 * declared keys passed as plain text, such as the `notice` argument of an effect.
 */
function collectJsonMessageKeys(
  value: unknown,
  declaredKeys: ReadonlySet<string>,
  out: Set<string>
): void {
  if (typeof value === 'string' && declaredKeys.has(value)) out.add(value)
  if (value === null || typeof value !== 'object') return
  if (Array.isArray(value)) {
    for (const item of value) collectJsonMessageKeys(item, declaredKeys, out)
    return
  }
  const rec = value as Record<string, unknown>
  if (typeof rec.$t === 'string' && rec.$t.length > 0) {
    out.add(rec.$t)
    const colon = rec.$t.indexOf(':')
    if (colon > 0 && colon + 1 < rec.$t.length) {
      out.add(rec.$t.slice(colon + 1))
    }
  }
  for (const child of Object.values(rec)) {
    collectJsonMessageKeys(child, declaredKeys, out)
  }
}

/** Collects all message keys referenced across pages, fragments, and project source files. */
function collectReferencedMessageKeys(
  project: IProject,
  declaredKeys: ReadonlySet<string>
): Set<string> {
  /** Set of message keys observed in use. */
  const used = new Set<string>()
  for (const page of project.pages) {
    collectJsonMessageKeys(page, declaredKeys, used)
  }
  for (const fragment of project.fragments?.values() ?? []) {
    collectJsonMessageKeys(fragment, declaredKeys, used)
  }
  for (const unit of project.units.values()) {
    if (unit.origin !== 'project' || unit.kind === 'messages') continue
    if (!existsSync(unit.file)) continue
    const src = readFileSync(unit.file, 'utf8')
    for (const match of src.matchAll(MEMBER_PROP_PATTERN)) {
      const prop = match[1]
      if (prop !== undefined && declaredKeys.has(prop)) used.add(prop)
    }
    for (const key of declaredKeys) {
      if (used.has(key)) continue
      if (
        src.includes(`'${key}'`) ||
        src.includes(`"${key}"`) ||
        src.includes(`\`${key}\``) ||
        src.includes(`:${key}'`) ||
        src.includes(`:${key}"`) ||
        src.includes(`:${key}\``)
      ) {
        used.add(key)
      }
    }
  }
  return used
}

/** Unwraps `as const`, `satisfies`, and parenthesized TypeScript AST expressions. */
function unwrapAstExpr(node: unknown): Record<string, unknown> | undefined {
  let cur = (node ?? undefined) as Record<string, unknown> | undefined
  while (
    cur !== undefined &&
    cur !== null &&
    (cur.type === 'TSAsExpression' ||
      cur.type === 'TSSatisfiesExpression' ||
      cur.type === 'ParenthesizedExpression')
  ) {
    cur = (cur.expression ?? undefined) as Record<string, unknown> | undefined
  }
  return cur ?? undefined
}

/** Static property key string of an AST ObjectProperty key node. */
function staticAstKeyName(keyNode: unknown): string | undefined {
  const k = keyNode as Record<string, unknown> | undefined
  if (k?.type === 'Identifier' && typeof k.name === 'string') return k.name
  if (k?.type === 'Literal' && typeof k.value === 'string') return k.value
  return undefined
}

/** Extracts all string fragments from a literal, template literal, or function body AST node. */
function collectMessageEntryStrings(node: unknown): readonly string[] {
  const unwrapped = unwrapAstExpr(node)
  if (unwrapped === undefined) return []
  if (unwrapped.type === 'Literal' && typeof unwrapped.value === 'string') {
    return [unwrapped.value]
  }
  const out: string[] = []
  walkAst(unwrapped, (n) => {
    if (n.type === 'Literal' && typeof n.value === 'string') {
      out.push(n.value)
    } else if (n.type === 'TemplateLiteral' && Array.isArray(n.quasis)) {
      const chunks: string[] = []
      for (const q of n.quasis) {
        const val = (
          q as { readonly value?: { readonly cooked?: unknown; readonly raw?: unknown } }
        ).value
        const text =
          typeof val?.cooked === 'string' ? val.cooked : typeof val?.raw === 'string' ? val.raw : ''
        if (text.length > 0) chunks.push(text)
      }
      if (chunks.length > 0) out.push(chunks.join(' '))
    }
  })
  return out
}

/** Extracts static `{ [locale]: Map<key, string[]> }` tables from a `messages/*.ts` unit file. */
function extractMessageLocales(
  filePath: string,
  catalogsExportName: string
): Readonly<Record<string, ReadonlyMap<string, readonly string[]>>> {
  if (!existsSync(filePath)) return {}
  /** Source text of the message unit file. */
  const source = readFileSync(filePath, 'utf8')
  /** Parsed AST. */
  const parsed = parseSync(filePath, source)
  /** Result map from locale name to declared key -> string fragments map. */
  const locales: Record<string, Map<string, readonly string[]>> = {}
  walkAst(parsed.program, (n) => {
    if (n.type !== 'VariableDeclarator') return
    const id = n.id as Record<string, unknown> | undefined
    if (id?.type !== 'Identifier' || id.name !== catalogsExportName) return
    const obj = unwrapAstExpr(n.init)
    if (obj?.type !== 'ObjectExpression' || !Array.isArray(obj.properties)) return
    for (const prop of obj.properties) {
      const p = prop as Record<string, unknown>
      if (p.type !== 'Property') continue
      const locale = staticAstKeyName(p.key)
      const valObj = unwrapAstExpr(p.value)
      if (
        locale === undefined ||
        valObj?.type !== 'ObjectExpression' ||
        !Array.isArray(valObj.properties)
      )
        continue
      const entries = new Map<string, readonly string[]>()
      for (const entry of valObj.properties) {
        const e = entry as Record<string, unknown>
        if (e.type !== 'Property') continue
        const msgKey = staticAstKeyName(e.key)
        if (msgKey === undefined) continue
        entries.set(msgKey, collectMessageEntryStrings(e.value))
      }
      locales[locale] = entries
    }
  })
  return locales
}

/** Checks `MESSAGE_KEY_MISSING` (always), `MESSAGE_KEY_UNUSED` (strict), and `UI_JARGON` (strict). */
function checkMessageCatalogs(project: IProject, strict: boolean, findings: IFinding[]): void {
  /** Parsed message units with their extracted locale key tables. */
  const parsedUnits: {
    readonly unit: IUnit
    readonly locales: Readonly<Record<string, ReadonlyMap<string, readonly string[]>>>
    readonly allKeys: ReadonlySet<string>
  }[] = []
  /** Union of all declared keys across project message catalogs. */
  const allDeclared = new Set<string>()
  for (const unit of project.units.values()) {
    if (unit.kind !== 'messages' || unit.origin !== 'project' || unit.config.kind !== 'messages')
      continue
    const locales = extractMessageLocales(unit.file, unit.config.catalogs)
    /** Union of keys across all locales in this message unit. */
    const unitKeys = new Set<string>()
    for (const [locale, entries] of Object.entries(locales)) {
      for (const [k, values] of entries) {
        unitKeys.add(k)
        allDeclared.add(k)
        if (!strict) continue
        const isCli = CLI_HELP_KEY_PATTERN.test(k)
        for (const v of values) {
          if (v.length === 0) continue
          const jargon = findUiJargonIssue(v, locale, isCli)
          if (jargon !== undefined) {
            findings.push({
              level: 'error',
              path: unit.path,
              code: HostErrorCode.UI_JARGON,
              address: `messages:${unit.id}`,
              message: `[${HostErrorCode.UI_JARGON}] ${hostErrorText.uiJargon(`messages "${unit.id}" (${locale}.${k})`, jargon)}`
            })
            break
          }
        }
      }
    }
    parsedUnits.push({ unit, locales, allKeys: unitKeys })
    /**
     * Locales required to contain every key: `zh` & `en` in strict mode, declared locales
     * otherwise.
     */
    const requiredLocales = strict ? (['zh', 'en'] as const) : Object.keys(locales)
    for (const locale of requiredLocales) {
      const table = locales[locale]
      for (const key of unitKeys) {
        if (table === undefined || !table.has(key)) {
          findings.push({
            level: 'error',
            path: unit.path,
            code: HostErrorCode.MESSAGE_KEY_MISSING,
            address: `messages:${unit.id}`,
            message: `[${HostErrorCode.MESSAGE_KEY_MISSING}] ${hostErrorText.messageKeyMissing(unit.id, key, locale)}`
          })
        }
      }
    }
  }
  if (!strict || parsedUnits.length === 0) return
  /** Referenced message keys across pages, fragments, and project units. */
  const used = collectReferencedMessageKeys(project, allDeclared)
  for (const entry of parsedUnits) {
    for (const key of entry.allKeys) {
      if (!used.has(key)) {
        findings.push({
          level: 'error',
          path: entry.unit.path,
          code: HostErrorCode.MESSAGE_KEY_UNUSED,
          address: `messages:${entry.unit.id}`,
          message: `[${HostErrorCode.MESSAGE_KEY_UNUSED}] ${hostErrorText.messageKeyUnused(entry.unit.id, key)}`
        })
      }
    }
  }
}

/**
 * Returns a normalized expression key when `node` references an action-dispatch field (e.g.
 * `action`, `input.action`, `payload.cmd`, `input['action']`), or `undefined` otherwise.
 */
function extractActionDispatchKey(node: unknown): string | undefined {
  const cur = unwrapAstExpr(node)
  if (cur === undefined) return undefined
  if (
    cur.type === 'Identifier' &&
    typeof cur.name === 'string' &&
    ACTION_DISPATCH_NAME.test(cur.name)
  ) {
    return cur.name
  }
  if (cur.type === 'MemberExpression') {
    const prop = cur.property as Record<string, unknown> | undefined
    const computed = cur.computed === true
    let propName: string | undefined
    if (!computed && prop?.type === 'Identifier' && typeof prop.name === 'string') {
      propName = prop.name
    } else if (computed && prop?.type === 'Literal' && typeof prop.value === 'string') {
      propName = prop.value
    }
    if (propName === undefined || !ACTION_DISPATCH_NAME.test(propName)) return undefined
    const obj = unwrapAstExpr(cur.object)
    const objName = obj?.type === 'Identifier' && typeof obj.name === 'string' ? obj.name : 'expr'
    return `${objName}.${propName}`
  }
  return undefined
}

/**
 * Detects whether an effect AST dispatches multiple string branches (`>= 2`) on an action field via
 * `switch` or `===`/`==` comparisons in a single O(N) walk.
 */
function detectEffectActionSwitch(
  program: unknown
): { readonly target: string; readonly branchCount: number } | undefined {
  /** Detected switch-statement dispatch, if any. */
  let switchHit: { readonly target: string; readonly branchCount: number } | undefined
  /** Distinct compared string literals grouped by action-dispatch expression key. */
  const comparedByTarget = new Map<string, Set<string>>()

  walkAst(program, (n) => {
    if (switchHit !== undefined) return
    if (n.type === 'SwitchStatement') {
      const target = extractActionDispatchKey(n.discriminant)
      if (target === undefined || !Array.isArray(n.cases)) return
      const literals = new Set<string>()
      for (const item of n.cases) {
        const c = item as Record<string, unknown>
        const test = unwrapAstExpr(c.test)
        if (test?.type === 'Literal' && typeof test.value === 'string') {
          literals.add(test.value)
        }
      }
      if (literals.size >= 2) {
        switchHit = { target, branchCount: literals.size }
      }
      return
    }
    if (n.type === 'BinaryExpression' && (n.operator === '===' || n.operator === '==')) {
      const left = unwrapAstExpr(n.left)
      const right = unwrapAstExpr(n.right)
      let target: string | undefined
      let literal: string | undefined
      if (right?.type === 'Literal' && typeof right.value === 'string') {
        target = extractActionDispatchKey(left)
        literal = right.value
      } else if (left?.type === 'Literal' && typeof left.value === 'string') {
        target = extractActionDispatchKey(right)
        literal = left.value
      }
      if (target === undefined || literal === undefined) return
      let set = comparedByTarget.get(target)
      if (set === undefined) {
        set = new Set<string>()
        comparedByTarget.set(target, set)
      }
      set.add(literal)
    }
  })

  if (switchHit !== undefined) return switchHit
  for (const [target, literals] of comparedByTarget) {
    if (literals.size >= 2) {
      return { target, branchCount: literals.size }
    }
  }
  return undefined
}

/**
 * Runs strict checks on project-local effects and derives: `UNIT_TOO_LARGE` (>150 code lines) and
 * `EFFECT_ACTION_SWITCH` (effects dispatching multiple behaviours on a string action field).
 */
function checkEffectsAndDerivesStrict(project: IProject, findings: IFinding[]): void {
  for (const unit of project.units.values()) {
    if (unit.origin !== 'project') continue
    if (unit.kind !== 'effect' && unit.kind !== 'derive') continue
    if (!existsSync(unit.file)) continue
    /** Raw source text of the effect or derive module. */
    const source = readFileSync(unit.file, 'utf8')
    /** Non-blank, non-comment code line count. */
    const lines = countCodeLines(source)
    if (lines > MAX_UNIT_CODE_LINES) {
      findings.push({
        level: 'error',
        path: unit.path,
        code: HostErrorCode.UNIT_TOO_LARGE,
        address: `${unit.kind}:${unit.id}`,
        message: `[${HostErrorCode.UNIT_TOO_LARGE}] ${hostErrorText.unitTooLarge(unit.kind, unit.id, lines, MAX_UNIT_CODE_LINES)}`
      })
    }
    if (unit.kind === 'effect') {
      const parsed = parseSync(unit.file, source)
      const hit = detectEffectActionSwitch(parsed.program)
      if (hit !== undefined) {
        findings.push({
          level: 'error',
          path: unit.path,
          code: HostErrorCode.EFFECT_ACTION_SWITCH,
          address: `effect:${unit.id}`,
          message: `[${HostErrorCode.EFFECT_ACTION_SWITCH}] ${hostErrorText.effectActionSwitch(unit.id, hit.target, hit.branchCount)}`
        })
      }
    }
  }
}

/** Number of nodes in the tree of `node`, a used fragment counting as one. */
function countTreeNodes(node: IPageNode): number {
  /** Nodes counted so far. */
  let count = 1
  for (const child of childNodesOf(node)) count += countTreeNodes(child)
  return count
}

/** Reports `TREE_TOO_LARGE` for the tree `root` of the page or fragment `id`. */
function checkTreeSize(
  kind: 'page' | 'fragment',
  id: string,
  path: string,
  root: IPageNode,
  findings: IFinding[]
): void {
  const nodes = countTreeNodes(root)
  if (nodes <= MAX_TREE_NODES) return
  findings.push({
    level: 'error',
    path,
    code: HostErrorCode.TREE_TOO_LARGE,
    address: `${kind}:${id}`,
    message: `[${HostErrorCode.TREE_TOO_LARGE}] ${hostErrorText.treeTooLarge(kind, id, nodes, MAX_TREE_NODES)}`
  })
}

/** Checks the size of every page and project fragment. */
function checkTreeSizes(project: IProject, findings: IFinding[]): void {
  for (const page of project.pages) checkTreeSize('page', page.id, page.path, page.root, findings)
  for (const fragment of project.fragments.values())
    if (fragment.origin === 'project')
      checkTreeSize('fragment', fragment.id, fragment.path, fragment.definition.root, findings)
}

/** Collects registered part ids (qualified and short leaf names) from `project` in O(N). */
function collectRegisteredPartIds(project: IProject): ReadonlySet<string> {
  /** Set of registered part identifiers used to recognize scoped part-variant selectors. */
  const ids = new Set<string>()
  for (const unit of project.units.values()) {
    if (unit.kind !== 'part') continue
    ids.add(unit.id)
    const colon = unit.id.lastIndexOf(':')
    if (colon >= 0 && colon + 1 < unit.id.length) {
      ids.add(unit.id.slice(colon + 1))
    }
  }
  return ids
}

/**
 * Returns true when a single-segment theme selector targets a registered part variant (e.g.
 * `card--compact`, `card[data-variant="compact"]`, `card:hover`, or `[data-part="card"]`).
 */
function isRegisteredPartVariantSelector(selector: string, partIds: ReadonlySet<string>): boolean {
  const trimmed = selector.trim()
  const dataPartMatch = /^\[data-part=["']?([^"'\]]+)["']?\]/.exec(trimmed)
  if (dataPartMatch?.[1] !== undefined) {
    return partIds.has(dataPartMatch[1])
  }
  const withoutDot = trimmed.startsWith('.') ? trimmed.slice(1) : trimmed
  /** Base class segment before pseudo-class or attribute selector. */
  const base = withoutDot.split(/[:[]/, 1)[0] ?? ''
  if (base.length === 0) return false
  if (partIds.has(base)) return true
  const bemIdx = base.indexOf('--')
  if (bemIdx > 0 && partIds.has(base.slice(0, bemIdx))) return true
  return false
}

/**
 * Checks project theme units for descendant selectors, `!important`, and ANY class rule not scoped
 * to a registered part variant (`THEME_RAW_CSS`).
 */
function checkThemeRawCss(project: IProject, findings: IFinding[]): void {
  /** Registered part ids eligible for scoped part-variant theme selectors. */
  const partIds = collectRegisteredPartIds(project)
  for (const unit of project.units.values()) {
    if (unit.origin !== 'project' || unit.kind !== 'theme' || unit.config.kind !== 'theme') {
      continue
    }
    const classes = unit.config.classes ?? {}
    for (const [selector, decls] of Object.entries(classes)) {
      if (/\s/.test(selector.trim())) {
        findings.push({
          level: 'error',
          path: unit.path,
          code: HostErrorCode.THEME_RAW_CSS,
          address: `theme:${unit.id}`,
          message: `[${HostErrorCode.THEME_RAW_CSS}] ${hostErrorText.themeRawCss(unit.id, `descendant selector "${selector}"`)}`
        })
      } else if (!isRegisteredPartVariantSelector(selector, partIds)) {
        findings.push({
          level: 'error',
          path: unit.path,
          code: HostErrorCode.THEME_RAW_CSS,
          address: `theme:${unit.id}`,
          message: `[${HostErrorCode.THEME_RAW_CSS}] ${hostErrorText.themeRawCss(unit.id, `non-variant class "${selector}" is not scoped to a registered part`)}`
        })
      }
      for (const [prop, val] of Object.entries(decls)) {
        if (typeof val !== 'string') continue
        if (/!important/i.test(val)) {
          findings.push({
            level: 'error',
            path: unit.path,
            code: HostErrorCode.THEME_RAW_CSS,
            address: `theme:${unit.id}`,
            message: `[${HostErrorCode.THEME_RAW_CSS}] ${hostErrorText.themeRawCss(unit.id, `"${selector}" property "${prop}" uses !important`)}`
          })
        }
      }
    }
    for (const [mode, tokens] of Object.entries(unit.config.tokens ?? {})) {
      for (const [tokenName, val] of Object.entries(tokens)) {
        if (typeof val === 'string' && /!important/i.test(val)) {
          findings.push({
            level: 'error',
            path: unit.path,
            code: HostErrorCode.THEME_RAW_CSS,
            address: `theme:${unit.id}`,
            message: `[${HostErrorCode.THEME_RAW_CSS}] ${hostErrorText.themeRawCss(unit.id, `token "${mode}.${tokenName}" uses !important`)}`
          })
        }
      }
    }
  }
}

/** Trivial prop keys that alone do not constitute a meaningful part example. */
const TRIVIAL_EXAMPLE_KEYS: ReadonlySet<string> = new Set(['testId', 'className', 'style'])

/**
 * Returns true when `examples` is non-empty and every entry sets at least one declared prop other
 * than `testId`, `className`, or `style` (unless the part declares zero non-trivial props).
 */
export function hasMeaningfulExamples(
  examples: readonly Readonly<Record<string, unknown>>[] | undefined,
  declaredProps: Readonly<Record<string, unknown>>
): boolean {
  if (!Array.isArray(examples) || examples.length === 0) return false
  const meaningfulDeclared = new Set<string>()
  for (const key of Object.keys(declaredProps)) {
    if (!TRIVIAL_EXAMPLE_KEYS.has(key)) meaningfulDeclared.add(key)
  }
  if (meaningfulDeclared.size === 0) return true
  for (const entry of examples) {
    if (entry === null || typeof entry !== 'object') return false
    let hasMeaningful = false
    for (const key of Object.keys(entry)) {
      if (meaningfulDeclared.has(key) && entry[key] !== undefined) {
        hasMeaningful = true
        break
      }
    }
    if (!hasMeaningful) return false
  }
  return true
}

/**
 * Checks library and plugin parts for non-empty, meaningful `examples` or `editor.examples`
 * (`PART_EXAMPLE_MISSING`).
 */
function checkLibraryPartExamples(project: IProject, findings: IFinding[]): void {
  for (const unit of project.units.values()) {
    if (unit.kind !== 'part' || unit.config.kind !== 'part') continue
    if (unit.origin !== 'library' && unit.origin !== 'plugin') continue
    const declaredProps = unit.config.props ?? {}
    const hasExamples =
      hasMeaningfulExamples(unit.config.examples, declaredProps) ||
      hasMeaningfulExamples(unit.config.editor?.examples, declaredProps)
    if (!hasExamples) {
      findings.push({
        level: 'warning',
        path: unit.path,
        code: HostErrorCode.PART_EXAMPLE_MISSING,
        address: `part:${unit.id}`,
        message: `[${HostErrorCode.PART_EXAMPLE_MISSING}] ${hostErrorText.partExampleMissing(unit.id)}`
      })
    }
  }
}

/** Extracts a human-facing string sample from a Literal or TemplateLiteral AST branch. */
function extractBranchTextSample(node: unknown): string | undefined {
  const cur = unwrapAstExpr(node)
  if (cur === undefined) return undefined
  if (cur.type === 'Literal' && typeof cur.value === 'string') {
    const trimmed = cur.value.trim()
    if (trimmed.length === 0 || LOCALE_TAG_ONLY.test(trimmed)) return undefined
    return isUserFacingLiteral(trimmed) ? trimmed.slice(0, 40) : undefined
  }
  if (cur.type === 'TemplateLiteral' && Array.isArray(cur.quasis)) {
    const parts: string[] = []
    for (const q of cur.quasis) {
      const val = (q as { readonly value?: { readonly cooked?: unknown; readonly raw?: unknown } })
        .value
      const text =
        typeof val?.cooked === 'string' ? val.cooked : typeof val?.raw === 'string' ? val.raw : ''
      if (text.trim().length > 0) parts.push(text.trim())
    }
    const joined = parts.join(' ').trim()
    if (joined.length > 0 && !LOCALE_TAG_ONLY.test(joined) && isUserFacingLiteral(joined)) {
      return joined.slice(0, 40)
    }
  }
  return undefined
}

/** Identifier pattern matching locale boolean aliases (`isZh`, `isEn`, `isChinese`, `isEnglish`). */
const LOCALE_ALIAS_IDENT = /^(?:is|use)?(?:Zh|En|Chinese|English)$/i

/** Pattern matching Han script characters for bilingual ternary detection. */
const HAN_SCRIPT_RE = /\p{Script=Han}/u

/** Pattern matching ASCII Latin words for bilingual ternary detection. */
const LATIN_WORD_RE = /[A-Za-z]{2,}/

/**
 * Returns true when an AST test expression compares a locale against `'zh'` or `'en'`, or tests a
 * locale alias.
 */
function isLocaleComparisonTest(node: unknown, localeAliases?: ReadonlySet<string>): boolean {
  const cur = unwrapAstExpr(node)
  if (cur === undefined) return false
  if (cur.type === 'UnaryExpression' && cur.operator === '!') {
    return isLocaleComparisonTest(cur.argument, localeAliases)
  }
  if (cur.type === 'Identifier' && typeof cur.name === 'string') {
    if (LOCALE_ALIAS_IDENT.test(cur.name)) return true
    if (localeAliases?.has(cur.name)) return true
  }
  if (cur.type === 'MemberExpression' && cur.computed !== true) {
    const prop = cur.property as { readonly type?: string; readonly name?: string } | undefined
    if (
      prop?.type === 'Identifier' &&
      typeof prop.name === 'string' &&
      LOCALE_ALIAS_IDENT.test(prop.name)
    ) {
      return true
    }
  }
  if (
    cur.type === 'BinaryExpression' &&
    (cur.operator === '===' ||
      cur.operator === '!==' ||
      cur.operator === '==' ||
      cur.operator === '!=')
  ) {
    const left = unwrapAstExpr(cur.left)
    const right = unwrapAstExpr(cur.right)
    if (
      right?.type === 'Literal' &&
      typeof right.value === 'string' &&
      LOCALE_COMPARE_LITERAL.test(right.value)
    ) {
      return true
    }
    if (
      left?.type === 'Literal' &&
      typeof left.value === 'string' &&
      LOCALE_COMPARE_LITERAL.test(left.value)
    ) {
      return true
    }
  }
  if (cur.type === 'CallExpression' && Array.isArray(cur.arguments) && cur.arguments.length === 1) {
    const name = callIdentifierName(cur.callee as Record<string, unknown> | undefined)
    if (name === 'startsWith') {
      const arg = unwrapAstExpr(cur.arguments[0])
      if (
        arg?.type === 'Literal' &&
        typeof arg.value === 'string' &&
        LOCALE_COMPARE_LITERAL.test(arg.value)
      ) {
        return true
      }
    }
  }
  return false
}

/**
 * Collects local variable names initialized from a locale comparison expression (e.g. `const zh =
 * locale === 'zh'`).
 */
function collectLocaleAliases(program: unknown): ReadonlySet<string> {
  const aliases = new Set<string>()
  walkAst(program, (n) => {
    if (n.type !== 'VariableDeclarator') return
    const id = n.id as { readonly type?: string; readonly name?: string } | undefined
    if (id?.type !== 'Identifier' || typeof id.name !== 'string') return
    if (isLocaleComparisonTest(n.init, aliases)) aliases.add(id.name)
  })
  return aliases
}

/** Returns true when two branch text samples form a bilingual Han/Latin pair. */
function isBilingualBranchPair(a: string | undefined, b: string | undefined): boolean {
  if (a === undefined || b === undefined) return false
  const aHan = HAN_SCRIPT_RE.test(a)
  const bHan = HAN_SCRIPT_RE.test(b)
  if (aHan && !bHan && LATIN_WORD_RE.test(b)) return true
  if (bHan && !aHan && LATIN_WORD_RE.test(a)) return true
  return false
}

/** Scans a parsed AST for locale-conditional or bilingual UI text ternaries (`LOCALE_TERNARY_TEXT`). */
function checkAstLocaleTernaryText(
  program: unknown,
  path: string,
  where: string,
  address: string | undefined,
  findings: IFinding[]
): void {
  const localeAliases = collectLocaleAliases(program)
  let reported = false
  walkAst(program, (n) => {
    if (reported || n.type !== 'ConditionalExpression') return
    const consSample = extractBranchTextSample(n.consequent)
    const altSample = extractBranchTextSample(n.alternate)
    const isLocaleTest = isLocaleComparisonTest(n.test, localeAliases)
    const isBilingual = isBilingualBranchPair(consSample, altSample)
    if (!isLocaleTest && !isBilingual) return
    const sample = consSample ?? altSample
    if (sample === undefined) return
    reported = true
    findings.push({
      level: 'error',
      path,
      code: HostErrorCode.LOCALE_TERNARY_TEXT,
      address,
      message: `[${HostErrorCode.LOCALE_TERNARY_TEXT}] ${hostErrorText.localeTernaryText(where, sample)}`
    })
  })
}

/**
 * Scans an arbitrary source directory (such as a plugin parts directory like
 * `packages/part-plugin-studio/src/parts/`) for `LOCALE_TERNARY_TEXT` violations in O(files).
 */
export function checkDirectoryLocaleTernaries(dirPath: string, rootDir?: string): IFinding[] {
  /** Collected `LOCALE_TERNARY_TEXT` findings across `dirPath`. */
  const findings: IFinding[] = []
  const baseRoot = rootDir !== undefined ? resolve(rootDir) : resolve(dirPath)
  const stack: string[] = [resolve(dirPath)]
  while (stack.length > 0) {
    const cur = stack.pop()
    if (cur === undefined || !existsSync(cur)) continue
    for (const entry of readdirSync(cur, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (SKIP_APP_SRC_DIRS.has(entry.name)) continue
        stack.push(join(cur, entry.name))
        continue
      }
      if (!entry.isFile()) continue
      if (!entry.name.endsWith('.ts') && !entry.name.endsWith('.tsx')) continue
      const fullPath = join(cur, entry.name)
      const rel = relative(baseRoot, fullPath).replaceAll('\\', '/')
      const source = readFileSync(fullPath, 'utf8')
      const parsed = parseSync(fullPath, source)
      checkAstLocaleTernaryText(parsed.program, rel, `file "${rel}"`, undefined, findings)
    }
  }
  return findings
}

/** Checks project-local units and referenced plugin parts for `LOCALE_TERNARY_TEXT`. */
function checkProjectLocaleTernaries(project: IProject, findings: IFinding[]): void {
  const checkedPluginDirs = new Set<string>()
  for (const unit of project.units.values()) {
    if (unit.origin === 'plugin' && unit.kind === 'part' && existsSync(unit.file)) {
      const normalized = unit.file.replace(/\\/g, '/')
      const partsIdx = normalized.lastIndexOf('/src/parts/')
      if (partsIdx >= 0) {
        const partsDir = unit.file.slice(0, partsIdx + '/src/parts'.length)
        if (!checkedPluginDirs.has(partsDir)) {
          checkedPluginDirs.add(partsDir)
          findings.push(...checkDirectoryLocaleTernaries(partsDir, project.root))
        }
      }
      continue
    }
    if (unit.origin !== 'project') continue
    if (
      unit.kind !== 'effect' &&
      unit.kind !== 'derive' &&
      unit.kind !== 'helper' &&
      unit.kind !== 'part'
    ) {
      continue
    }
    if (!existsSync(unit.file)) continue
    const source = readFileSync(unit.file, 'utf8')
    const parsed = parseSync(unit.file, source)
    checkAstLocaleTernaryText(
      parsed.program,
      unit.path,
      `${unit.kind} "${unit.id}"`,
      `${unit.kind}:${unit.id}`,
      findings
    )
  }
}

/** Returns offending layout/color/spacing CSS property names inside an inline `style` record. */
function findForbiddenInlineStyleProps(style: unknown): string[] {
  if (style === null || typeof style !== 'object' || Array.isArray(style)) return []
  const bad: string[] = []
  for (const key of Object.keys(style as Readonly<Record<string, unknown>>)) {
    const kebab = key.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`).toLowerCase()
    if (FORBIDDEN_INLINE_STYLE_PROPS.has(kebab)) bad.push(key)
  }
  return bad
}

/** Recursively checks a page/fragment/layout metadata node tree for `INLINE_STYLE_LAYOUT`. */
function checkNodeInlineStyleLayout(
  node: Readonly<Record<string, unknown>>,
  path: string,
  ownerLabel: string,
  addressPrefix: string,
  findings: IFinding[]
): void {
  const nodeId = typeof node.id === 'string' ? node.id : 'root'
  const bad = findForbiddenInlineStyleProps(node.style)
  if (bad.length > 0) {
    findings.push({
      level: 'error',
      path,
      code: HostErrorCode.INLINE_STYLE_LAYOUT,
      address: `${addressPrefix}/${nodeId}`,
      message: `[${HostErrorCode.INLINE_STYLE_LAYOUT}] ${hostErrorText.inlineStyleLayout(`${ownerLabel} node "${nodeId}"`, bad)}`
    })
  }
  const children = node.children
  if (Array.isArray(children)) {
    for (const child of children) {
      if (child !== null && typeof child === 'object') {
        checkNodeInlineStyleLayout(
          child as Readonly<Record<string, unknown>>,
          path,
          ownerLabel,
          addressPrefix,
          findings
        )
      }
    }
  }
}

/** Checks pages, fragments, and project layouts for inline layout/color/spacing `style` objects. */
function checkInlineStyleLayout(project: IProject, findings: IFinding[]): void {
  for (const page of project.pages) {
    checkNodeInlineStyleLayout(
      page.root as unknown as Readonly<Record<string, unknown>>,
      page.path,
      `page "${page.id}"`,
      `node:${page.id}`,
      findings
    )
  }
  for (const fragment of project.fragments?.values() ?? []) {
    if (fragment.origin !== 'project') continue
    checkNodeInlineStyleLayout(
      fragment.definition.root as unknown as Readonly<Record<string, unknown>>,
      fragment.path,
      `fragment "${fragment.id}"`,
      `fragment:${fragment.id}`,
      findings
    )
  }
  for (const unit of project.units.values()) {
    if (unit.origin !== 'project' || unit.kind !== 'layout' || unit.config.kind !== 'layout') {
      continue
    }
    const badTop = findForbiddenInlineStyleProps(unit.config.style)
    if (badTop.length > 0) {
      findings.push({
        level: 'error',
        path: unit.path,
        code: HostErrorCode.INLINE_STYLE_LAYOUT,
        address: `layout:${unit.id}`,
        message: `[${HostErrorCode.INLINE_STYLE_LAYOUT}] ${hostErrorText.inlineStyleLayout(`layout "${unit.id}"`, badTop)}`
      })
    }
    if (unit.config.root !== undefined) {
      checkNodeInlineStyleLayout(
        unit.config.root,
        unit.path,
        `layout "${unit.id}"`,
        `layout:${unit.id}`,
        findings
      )
    }
  }
}

/** Validates declarative `project.config.boot` mirrors and startup hooks via the shared resolver. */
function checkProjectBootConfig(project: IProject, findings: IFinding[]): void {
  if (project.config.boot === undefined) return
  /** Shared boot-entry resolution and diagnostic list. */
  const resolved = resolveProjectBootConfig(project)
  for (const err of resolved.errors) {
    findings.push({
      level: 'error',
      path: err.path,
      code: err.code,
      message: `[${err.code}] ${err.message}`
    })
  }
}

/**
 * Runs the mechanical metadata-discipline checks on `project` and appends findings.
 *
 * `PART_FETCHES` and `MESSAGE_KEY_MISSING` always run. When `options.strict` is `true` or
 * `project.config.strictMetadata === true`, all strict checks (`APP_PART_COMPOSES`,
 * `APP_PART_STATE`, `APP_PART_TOO_LARGE`, `APP_HELPER_UI`, `APP_PART_TEXT`, `PAGE_TOO_COARSE`,
 * `APP_HANDWRITTEN_UI`, `MESSAGE_KEY_UNUSED`, `EFFECT_ACTION_SWITCH`, `UNIT_TOO_LARGE`) run as
 * errors with exact non-negotiable thresholds.
 */
export function checkMetadataDiscipline(
  project: IProject,
  findings: IFinding[],
  options?: IMetadataDisciplineOptions
): void {
  /** Whether strict metadata-first enforcement is enabled (`--strict` or `strictMetadata: true`). */
  const strict = options?.strict === true || project.config.strictMetadata === true
  /** Per-part code line and JSX element counts. */
  const partStats = new Map<string, { readonly lines: number; readonly jsxCount: number }>()

  for (const unit of project.units.values()) {
    if (!isProjectPart(unit)) continue
    if (!existsSync(unit.file)) continue
    /** Raw source text of the part file. */
    const source = readFileSync(unit.file, 'utf8')
    /** Non-blank, non-comment code line count. */
    const lines = countCodeLines(source)
    /** Parsed AST for fetch, composition, hook, JSX count, and text checks. */
    const parsed = parseSync(unit.file, source)
    checkPartFetchesAst(unit, parsed.program, findings)

    if (!strict) continue

    const metrics = analyzeAppPartAst(unit, parsed.program)
    partStats.set(unit.id, { lines, jsxCount: metrics.jsxCount })

    if (lines > MAX_PART_CODE_LINES || metrics.jsxCount > MAX_PART_JSX_ELEMENTS) {
      findings.push({
        level: 'error',
        path: unit.path,
        code: HostErrorCode.APP_PART_TOO_LARGE,
        address: `part:${unit.id}`,
        message: `[${HostErrorCode.APP_PART_TOO_LARGE}] ${hostErrorText.appPartTooLarge(unit.id, lines, metrics.jsxCount)}`
      })
    }
    if (metrics.components.size > 1) {
      findings.push({
        level: 'error',
        path: unit.path,
        code: HostErrorCode.APP_PART_COMPOSES,
        address: `part:${unit.id}`,
        message: `[${HostErrorCode.APP_PART_COMPOSES}] ${hostErrorText.appPartComposes(unit.id, [...metrics.components])}`
      })
    }
    if (metrics.firstHook !== undefined) {
      findings.push({
        level: 'error',
        path: unit.path,
        code: HostErrorCode.APP_PART_STATE,
        address: `part:${unit.id}`,
        message: `[${HostErrorCode.APP_PART_STATE}] ${hostErrorText.appPartState(unit.id, metrics.firstHook)}`
      })
    }
    if (metrics.firstTextSample !== undefined) {
      findings.push({
        level: 'error',
        path: unit.path,
        code: HostErrorCode.APP_PART_TEXT,
        address: `part:${unit.id}`,
        message: `[${HostErrorCode.APP_PART_TEXT}] ${hostErrorText.appPartText(`part "${unit.id}"`, metrics.firstTextSample)}`
      })
    }
    if (INLINE_GLSL_PATTERN.test(source)) {
      findings.push({
        level: 'error',
        path: unit.path,
        code: HostErrorCode.APP_HANDWRITTEN_UI,
        address: `part:${unit.id}`,
        message: `[${HostErrorCode.APP_HANDWRITTEN_UI}] ${hostErrorText.appHandwrittenUi(unit.path, 'inline GLSL shader in app part; use @migaia/part-plugin-graphics material parts')}`
      })
    }
  }

  if (strict) {
    checkEffectsAndDerivesStrict(project, findings)
    checkTreeSizes(project, findings)
    checkProjectLocaleTernaries(project, findings)
    for (const extraDir of options?.extraLocaleCheckDirs ?? []) {
      findings.push(...checkDirectoryLocaleTernaries(extraDir, options?.appRoot ?? extraDir))
    }
    checkInlineStyleLayout(project, findings)
    checkLibraryPartExamples(project, findings)
    checkThemeRawCss(project, findings)
    checkProjectStyles(project, findings)
    scanHelpersAndHooksDir(project.root, join(project.root, 'helpers'), true, findings)
    scanHelpersAndHooksDir(project.root, join(project.root, 'hooks'), false, findings)

    for (const page of project.pages) {
      checkPageCoarseness(project, page, partStats, findings)
      checkPageLiteralProps(page, page.root, findings)
    }

    /** Resolved app root directory for `APP_HANDWRITTEN_UI` `src/` scan. */
    const appRoot =
      options?.appRoot !== undefined
        ? resolve(options.appRoot)
        : basename(project.root) === 'metadata'
          ? dirname(project.root)
          : undefined
    if (appRoot !== undefined && !holdsRulesOnly(project)) {
      const srcRoot = join(appRoot, 'src')
      if (existsSync(srcRoot) && statSync(srcRoot).isDirectory()) {
        scanAppSrcDir(srcRoot, srcRoot, appRoot, findings)
      }
    }
  }

  checkProjectBootConfig(project, findings)
  checkMessageCatalogs(project, strict, findings)
}
