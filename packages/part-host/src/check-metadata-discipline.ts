/**
 * Metadata-first discipline checker (`@migaia/part-host`):
 *
 * Enforces the seven mechanical checks that keep apps composed in metadata from fine-grained,
 * i18n-clean, network-free parts:
 *
 * - `PART_TOO_LARGE`: project/app part TSX file exceeding 150 code lines;
 * - `PART_LITERAL_TEXT`: literal user-facing JSX text or string in a project part, or literal
 *   user-facing string prop in a page JSON instead of `$t` / bound props;
 * - `PART_FETCHES`: `fetch`, `httpRequest`, or direct resource call inside a part;
 * - `PAGE_TOO_COARSE`: page JSON tree that is a single non-library part (or shell + 1 hand-written
 *   app view blob), or references an app part exceeding the 150-line ceiling;
 * - `APP_HANDWRITTEN_UI`: TSX or CSS under `<appRoot>/src` outside declared bootstrap files, or
 *   inline GLSL inside app parts;
 * - `MESSAGE_KEY_MISSING`: message key missing from `zh` or `en`;
 * - `MESSAGE_KEY_UNUSED`: message key declared in `messages/` never referenced in the project.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { parseSync } from 'oxc-parser'
import type { IFinding } from './check.ts'
import { countCodeLines } from './check-structure.ts'
import { HostErrorCode } from './error-code.ts'
import { resolvePartId, type IPage, type IPageNode, type IProject, type IUnit } from './scan.ts'
import { hostErrorText } from './text.ts'

/** Maximum non-blank, non-comment code lines allowed for a single project/app part file. */
export const MAX_PART_CODE_LINES = 150

/** Options controlling `checkMetadataDiscipline`. */
export type IMetadataDisciplineOptions = {
  /**
   * When `true`, enforces all 7 checks as errors (`PART_TOO_LARGE`, `PART_LITERAL_TEXT`,
   * `PART_FETCHES`, `PAGE_TOO_COARSE`, `APP_HANDWRITTEN_UI`, `MESSAGE_KEY_MISSING`,
   * `MESSAGE_KEY_UNUSED`). When `false`, only `PART_FETCHES` and `MESSAGE_KEY_MISSING` run.
   */
  readonly strict?: boolean
  /** Optional app root directory containing `src/` for `APP_HANDWRITTEN_UI` checks. */
  readonly appRoot?: string
}

/** JSX attribute names whose literal string values are user-facing copy (must use `$t` / props). */
const USER_FACING_ATTRS: ReadonlySet<string> = new Set([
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

/** Pure punctuation / whitespace / icon-separator strings exempted from `PART_LITERAL_TEXT`. */
const NON_TEXT_ONLY = /^[\s\d.,:;!?/\\|·•›‹—–\-+*=()[\]{}<>#@%&~^`'"]+$/

/** True when `raw` looks like user-visible human text (contains letters or CJK characters). */
function isUserFacingLiteral(raw: string): boolean {
  /** Trimmed candidate string. */
  const trimmed = raw.trim()
  if (trimmed.length === 0) return false
  if (NON_TEXT_ONLY.test(trimmed)) return false
  return /[\p{L}\p{Script=Han}]/u.test(trimmed)
}

/** Walks an AST recursively, invoking `visit` on every node in O(N) time. */
function walkAst(node: unknown, visit: (n: Record<string, unknown>) => void): void {
  if (node === null || typeof node !== 'object') return
  const rec = node as Record<string, unknown>
  if (typeof rec.type === 'string') visit(rec)
  for (const val of Object.values(rec)) {
    if (Array.isArray(val)) {
      for (const item of val) walkAst(item, visit)
    } else if (val !== null && typeof val === 'object') {
      walkAst(val, visit)
    }
  }
}

/** Returns true when `unit` is a project-local part (not from a plugin or external library). */
function isProjectPart(unit: IUnit): boolean {
  return unit.kind === 'part' && unit.origin === 'project'
}

/** Checks a single project part AST for `PART_FETCHES` (`fetch`, `httpRequest`, resource calls). */
function checkPartFetchesAst(unit: IUnit, program: unknown, findings: IFinding[]): void {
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

/** Checks a single project part AST for `PART_LITERAL_TEXT` in JSX text and user-facing props. */
function checkPartLiteralTextAst(unit: IUnit, program: unknown, findings: IFinding[]): void {
  /** Guard emitting at most one representative finding per part to avoid noisy floods. */
  let reported = false
  walkAst(program, (n) => {
    if (reported) return
    if (n.type === 'JSXText' && typeof n.value === 'string' && isUserFacingLiteral(n.value)) {
      reported = true
      findings.push({
        level: 'error',
        path: unit.path,
        code: HostErrorCode.PART_LITERAL_TEXT,
        address: `part:${unit.id}`,
        message: `[${HostErrorCode.PART_LITERAL_TEXT}] ${hostErrorText.partLiteralText(`part "${unit.id}"`, n.value.trim().slice(0, 40))}`
      })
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
        reported = true
        findings.push({
          level: 'error',
          path: unit.path,
          code: HostErrorCode.PART_LITERAL_TEXT,
          address: `part:${unit.id}`,
          message: `[${HostErrorCode.PART_LITERAL_TEXT}] ${hostErrorText.partLiteralText(`part "${unit.id}" attr "${attrName}"`, valNode.value.trim().slice(0, 40))}`
        })
      }
      return
    }
    if (n.type === 'JSXExpressionContainer') {
      const expr = n.expression as Record<string, unknown> | undefined
      if (
        expr?.type === 'Literal' &&
        typeof expr.value === 'string' &&
        isUserFacingLiteral(expr.value)
      ) {
        reported = true
        findings.push({
          level: 'error',
          path: unit.path,
          code: HostErrorCode.PART_LITERAL_TEXT,
          address: `part:${unit.id}`,
          message: `[${HostErrorCode.PART_LITERAL_TEXT}] ${hostErrorText.partLiteralText(`part "${unit.id}"`, expr.value.trim().slice(0, 40))}`
        })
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
        if (sample !== undefined) {
          reported = true
          findings.push({
            level: 'error',
            path: unit.path,
            code: HostErrorCode.PART_LITERAL_TEXT,
            address: `part:${unit.id}`,
            message: `[${HostErrorCode.PART_LITERAL_TEXT}] ${hostErrorText.partLiteralText(`part "${unit.id}"`, sample.trim().slice(0, 40))}`
          })
        }
      }
    }
  })
}

/** Counts total nodes and collects referenced project-local part ids in a page subtree. */
function inspectPageSubtree(
  project: IProject,
  node: IPageNode,
  stats: { count: number; projectParts: Set<string>; hasFragment: boolean }
): void {
  stats.count += 1
  if (node.fragment !== undefined) stats.hasFragment = true
  if (typeof node.part === 'string' && node.part.length > 0) {
    const resolved = resolvePartId(project, node.part)
    if (resolved.status === 'found' && isProjectPart(resolved.unit)) {
      stats.projectParts.add(resolved.unit.id)
    }
  }
  for (const child of node.children ?? []) {
    inspectPageSubtree(project, child, stats)
  }
}

/** Checks a page node subtree for literal user-facing string props (`PART_LITERAL_TEXT`). */
function checkPageLiteralProps(page: IPage, node: IPageNode, findings: IFinding[]): void {
  for (const [prop, val] of Object.entries(node.props ?? {})) {
    if (!USER_FACING_PAGE_PROPS.has(prop)) continue
    if (typeof val === 'string' && isUserFacingLiteral(val)) {
      findings.push({
        level: 'error',
        path: page.path,
        code: HostErrorCode.PART_LITERAL_TEXT,
        address: `node:${page.id}/${node.id}`,
        message: `[${HostErrorCode.PART_LITERAL_TEXT}] ${hostErrorText.partLiteralText(`page "${page.id}" node "${node.id}" prop "${prop}"`, val.trim().slice(0, 40))}`
      })
    }
  }
  for (const child of node.children ?? []) {
    checkPageLiteralProps(page, child, findings)
  }
}

/** Checks a single page JSON for `PAGE_TOO_COARSE`. */
function checkPageCoarseness(
  project: IProject,
  page: IPage,
  partLineCounts: ReadonlyMap<string, number>,
  findings: IFinding[]
): void {
  /** Collected node and project-part statistics for `page`. */
  const stats = { count: 0, projectParts: new Set<string>(), hasFragment: false }
  inspectPageSubtree(project, page.root, stats)
  if (!stats.hasFragment && stats.count <= 2 && stats.projectParts.size > 0) {
    findings.push({
      level: 'error',
      path: page.path,
      code: HostErrorCode.PAGE_TOO_COARSE,
      address: `page:${page.id}`,
      message: `[${HostErrorCode.PAGE_TOO_COARSE}] ${hostErrorText.pageTooCoarse(page.id, `${stats.count} node(s) delegating to project part(s): ${[...stats.projectParts].join(', ')}`)}`
    })
    return
  }
  for (const partId of stats.projectParts) {
    const lines = partLineCounts.get(partId) ?? 0
    if (lines > MAX_PART_CODE_LINES) {
      findings.push({
        level: 'error',
        path: page.path,
        code: HostErrorCode.PAGE_TOO_COARSE,
        address: `page:${page.id}`,
        message: `[${HostErrorCode.PAGE_TOO_COARSE}] ${hostErrorText.pageTooCoarse(page.id, `references oversized app part "${partId}" (${lines} lines > ${MAX_PART_CODE_LINES})`)}`
      })
      return
    }
  }
}

/** Recursively scans `<appRoot>/src` for hand-written `.tsx`/`.css` outside bootstrap files. */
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
    if (!entry.name.endsWith('.tsx') && !entry.name.endsWith('.css')) continue
    /** Path relative to `<appRoot>/src` using POSIX slashes. */
    const relFromSrc = relative(srcRoot, join(currentDir, entry.name)).replaceAll('\\', '/')
    if (ALLOWED_BOOTSTRAP_SRC.has(relFromSrc)) continue
    /** Path relative to `<appRoot>`. */
    const relFromApp = relative(appRoot, join(currentDir, entry.name)).replaceAll('\\', '/')
    findings.push({
      level: 'error',
      path: relFromApp,
      code: HostErrorCode.APP_HANDWRITTEN_UI,
      message: `[${HostErrorCode.APP_HANDWRITTEN_UI}] ${hostErrorText.appHandwrittenUi(relFromApp, 'hand-written TSX/CSS outside declared bootstrap files')}`
    })
  }
}

/** Collects all `$t` message keys (both raw and `<ns>:`-stripped) referenced in a JSON value tree. */
function collectJsonMessageKeys(value: unknown, out: Set<string>): void {
  if (value === null || typeof value !== 'object') return
  if (Array.isArray(value)) {
    for (const item of value) collectJsonMessageKeys(item, out)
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
    collectJsonMessageKeys(child, out)
  }
}

/** Pattern extracting `.propName` member accesses from source files in a single O(n) pass. */
const MEMBER_PROP_PATTERN = /\.([A-Za-z_$][A-Za-z0-9_$]*)\b/g

/** Collects all message keys referenced across pages, fragments, and project source files. */
function collectReferencedMessageKeys(
  project: IProject,
  declaredKeys: ReadonlySet<string>
): Set<string> {
  /** Set of message keys observed in use. */
  const used = new Set<string>()
  for (const page of project.pages) {
    collectJsonMessageKeys(page, used)
  }
  for (const fragment of project.fragments?.values() ?? []) {
    collectJsonMessageKeys(fragment, used)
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
  let cur = node as Record<string, unknown> | undefined
  while (
    cur !== undefined &&
    (cur.type === 'TSAsExpression' ||
      cur.type === 'TSSatisfiesExpression' ||
      cur.type === 'ParenthesizedExpression')
  ) {
    cur = cur.expression as Record<string, unknown> | undefined
  }
  return cur
}

/** Static property key string of an AST ObjectProperty key node. */
function staticAstKeyName(keyNode: unknown): string | undefined {
  const k = keyNode as Record<string, unknown> | undefined
  if (k?.type === 'Identifier' && typeof k.name === 'string') return k.name
  if (k?.type === 'Literal' && typeof k.value === 'string') return k.value
  return undefined
}

/** Extracts static `{ [locale]: { [key]: string } }` tables from a `messages/*.ts` unit file. */
function extractMessageLocales(
  filePath: string,
  catalogsExportName: string
): Readonly<Record<string, ReadonlySet<string>>> {
  if (!existsSync(filePath)) return {}
  /** Source text of the message unit file. */
  const source = readFileSync(filePath, 'utf8')
  /** Parsed AST. */
  const parsed = parseSync(filePath, source)
  /** Result map from locale name to declared key set. */
  const locales: Record<string, Set<string>> = {}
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
      const keys = new Set<string>()
      for (const entry of valObj.properties) {
        const e = entry as Record<string, unknown>
        if (e.type !== 'Property') continue
        const msgKey = staticAstKeyName(e.key)
        if (msgKey !== undefined) keys.add(msgKey)
      }
      locales[locale] = keys
    }
  })
  return locales
}

/** Checks `MESSAGE_KEY_MISSING` (always) and `MESSAGE_KEY_UNUSED` (when `strict`). */
function checkMessageCatalogs(project: IProject, strict: boolean, findings: IFinding[]): void {
  /** Parsed message units with their extracted locale key tables. */
  const parsedUnits: {
    readonly unit: IUnit
    readonly locales: Readonly<Record<string, ReadonlySet<string>>>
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
    for (const keySet of Object.values(locales)) {
      for (const k of keySet) {
        unitKeys.add(k)
        allDeclared.add(k)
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
 * Runs the mechanical metadata-discipline checks on `project` and appends findings.
 *
 * `PART_FETCHES` and `MESSAGE_KEY_MISSING` always run. When `options.strict` is `true` (or
 * `project.config.strictMetadata === true`), `PART_TOO_LARGE`, `PART_LITERAL_TEXT`,
 * `PAGE_TOO_COARSE`, `APP_HANDWRITTEN_UI`, and `MESSAGE_KEY_UNUSED` also run as errors.
 */
export function checkMetadataDiscipline(
  project: IProject,
  findings: IFinding[],
  options?: IMetadataDisciplineOptions
): void {
  /** Whether strict metadata-first enforcement is enabled. */
  const strict = options?.strict === true || project.config.strictMetadata === true
  /** Code line counts per project-local part id. */
  const partLineCounts = new Map<string, number>()

  for (const unit of project.units.values()) {
    if (!isProjectPart(unit)) continue
    if (!existsSync(unit.file)) continue
    /** Raw source text of the part file. */
    const source = readFileSync(unit.file, 'utf8')
    /** Non-blank, non-comment code line count. */
    const lines = countCodeLines(source)
    partLineCounts.set(unit.id, lines)

    if (strict && lines > MAX_PART_CODE_LINES) {
      findings.push({
        level: 'error',
        path: unit.path,
        code: HostErrorCode.PART_TOO_LARGE,
        address: `part:${unit.id}`,
        message: `[${HostErrorCode.PART_TOO_LARGE}] ${hostErrorText.partTooLarge(unit.id, lines, MAX_PART_CODE_LINES)}`
      })
    }
    if (strict && INLINE_GLSL_PATTERN.test(source)) {
      findings.push({
        level: 'error',
        path: unit.path,
        code: HostErrorCode.APP_HANDWRITTEN_UI,
        address: `part:${unit.id}`,
        message: `[${HostErrorCode.APP_HANDWRITTEN_UI}] ${hostErrorText.appHandwrittenUi(unit.path, 'inline GLSL shader in app part; use @migaia/part-plugin-graphics material parts')}`
      })
    }

    /** Parsed AST for `PART_FETCHES` and `PART_LITERAL_TEXT`. */
    const parsed = parseSync(unit.file, source)
    checkPartFetchesAst(unit, parsed.program, findings)
    if (strict) {
      checkPartLiteralTextAst(unit, parsed.program, findings)
    }
  }

  if (strict) {
    for (const page of project.pages) {
      checkPageCoarseness(project, page, partLineCounts, findings)
      checkPageLiteralProps(page, page.root, findings)
    }

    /** Resolved app root directory for `APP_HANDWRITTEN_UI` `src/` scan. */
    const appRoot =
      options?.appRoot !== undefined
        ? resolve(options.appRoot)
        : basename(project.root) === 'metadata'
          ? dirname(project.root)
          : undefined
    if (appRoot !== undefined) {
      const srcRoot = join(appRoot, 'src')
      if (existsSync(srcRoot) && statSync(srcRoot).isDirectory()) {
        scanAppSrcDir(srcRoot, srcRoot, appRoot, findings)
      }
    }
  }

  checkMessageCatalogs(project, strict, findings)
}
