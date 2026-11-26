/**
 * Minimal `partom extract` AST tool (`framework/extract.ts`): Parses an existing React `.tsx`
 * component with `oxc-parser`, extracts its exported PascalCase component name, prop contract
 * (`string`, `number`, `boolean`, `array`, `object`, `any`, plus string-literal option unions),
 * `on<Event>` callbacks, and `children` container flag, and emits a standalone `index.tsx` part
 * module wrapped with `export default definePart(...)`.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseSync } from 'oxc-parser'
import type { IPartConfig, IPropSpec, IPropType } from '@migaia/part-host'
import { createHostError, HostErrorCode } from '@migaia/part-host'
import { hostErrorText } from '@migaia/part-host'

/** Root plumbing props injected by generated wrappers (`IRootProps`), excluded from domain `props`. */
const ROOT_PROP_NAMES = new Set(['attrs', 'style', 'className'])
/** Built-in generic type names classified as `'array'`. */
const ARRAY_TYPE_NAMES = new Set(['Array', 'ReadonlyArray'])
/** Built-in generic type names classified as `'object'`. */
const OBJECT_TYPE_NAMES = new Set(['Record', 'Readonly', 'Partial', 'Required', 'Pick', 'Omit'])
/** Wrapper callees recognized around React components (`memo`, `forwardRef`). */
const COMPONENT_WRAPPERS = new Set(['memo', 'forwardRef'])
/** React function-component type wrappers (`FC`, `FunctionComponent`). */
const FC_TYPE_NAMES = new Set(['FC', 'FunctionComponent'])
/** AST node types unwrapped when inspecting expressions. */
const WRAPPER_EXPR_TYPES = new Set([
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSNonNullExpression',
  'ParenthesizedExpression'
])

/** Structured extraction result returned by `extractPartFromSource`. */
export type IExtractedPart = {
  readonly component: string
  readonly partId: string
  readonly props: Readonly<Record<string, IPropSpec>>
  readonly events: readonly string[]
  readonly container: boolean
  readonly config: IPartConfig
}

/** Converts a PascalCase component name (e.g. `ShinyText`) to kebab-case part id (`shiny-text`). */
export function toKebabCase(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .toLowerCase()
}

/** Unwraps `as`, `satisfies`, `!`, and parenthesized expressions. */
function unwrapExpr(node: any): any {
  /** Current AST cursor. */
  let cur = node
  while (cur && WRAPPER_EXPR_TYPES.has(cur.type)) cur = cur.expression
  return cur
}

/** Extracts the right-most identifier name of a TypeScript type name node (`Foo` or `React.FC`). */
function typeRefName(node: any): string | undefined {
  if (node?.type === 'Identifier') return node.name
  return node?.type === 'TSQualifiedName' && node.right?.type === 'Identifier'
    ? node.right.name
    : undefined
}

/**
 * Extracts the props type AST node from a function declaration/expression or `FC<Props>`
 * annotation.
 */
function extractComponentPropsType(fnNode: any, idTypeNode?: any): any {
  /** First parameter of the component function, if present. */
  const first = fnNode?.params?.[0]
  /**
   * Explicit type annotation on the first parameter (supports `props: P`, `{ a }: P`, default
   * param).
   */
  const paramType =
    first?.typeAnnotation?.typeAnnotation ??
    (first?.type === 'AssignmentPattern' ? first.left?.typeAnnotation?.typeAnnotation : undefined)
  if (paramType) return paramType
  if (idTypeNode?.type !== 'TSTypeReference') return undefined
  /** Referenced type name on the variable identifier (e.g. `FC` or `React.FC`). */
  const refName = typeRefName(idTypeNode.typeName)
  /** Generic type argument list on `FC<Props>`. */
  const typeArgs = idTypeNode.typeArguments?.params ?? idTypeNode.typeParameters?.params
  return refName !== undefined && FC_TYPE_NAMES.has(refName) ? typeArgs?.[0] : undefined
}

/** Unwraps `memo(fn)` / `forwardRef(fn)` to locate the inner render function AST node. */
function unwrapComponentFn(node: any): any {
  /** Unwrapped candidate expression. */
  const cur = unwrapExpr(node)
  if (cur?.type === 'ArrowFunctionExpression' || cur?.type === 'FunctionExpression') return cur
  if (cur?.type !== 'CallExpression') return undefined
  /** Callee name of wrapper call. */
  const calleeName =
    cur.callee?.type === 'Identifier' ? cur.callee.name : cur.callee?.property?.name
  return calleeName !== undefined && COMPONENT_WRAPPERS.has(calleeName) && cur.arguments?.[0]
    ? unwrapComponentFn(cur.arguments[0])
    : undefined
}

/** Collects top-level type alias and interface declarations into a lookup map for O(1) resolution. */
function collectTypeDecls(program: any): ReadonlyMap<string, any> {
  /** Map from declared type/interface name to its AST body/type node. */
  const decls = new Map<string, any>()
  for (const stmt of program.body ?? []) {
    /** Unwrapped declaration statement inside `export` or top-level scope. */
    const decl = stmt.type === 'ExportNamedDeclaration' ? stmt.declaration : stmt
    if (decl?.type === 'TSTypeAliasDeclaration' && decl.id?.name)
      decls.set(decl.id.name, decl.typeAnnotation)
    else if (decl?.type === 'TSInterfaceDeclaration' && decl.id?.name)
      decls.set(decl.id.name, decl.body)
  }
  return decls
}

/** Finds the first exported PascalCase React component declaration in a parsed program. */
function findExportedComponent(
  program: any
): { readonly name: string; readonly propsTypeNode: any } | undefined {
  for (const stmt of program.body ?? []) {
    if (stmt.type !== 'ExportNamedDeclaration' && stmt.type !== 'ExportDefaultDeclaration') continue
    /** Exported declaration AST node. */
    const decl = stmt.declaration
    if (
      decl?.type === 'FunctionDeclaration' &&
      typeof decl.id?.name === 'string' &&
      /^[A-Z]/.test(decl.id.name)
    ) {
      return { name: decl.id.name, propsTypeNode: extractComponentPropsType(decl) }
    }
    if (decl?.type !== 'VariableDeclaration') continue
    for (const v of decl.declarations ?? []) {
      if (v.id?.type !== 'Identifier' || !/^[A-Z]/.test(v.id.name)) continue
      /** Resolved function node behind the variable initializer. */
      const fn = unwrapComponentFn(v.init)
      if (fn)
        return {
          name: v.id.name,
          propsTypeNode: extractComponentPropsType(fn, v.id.typeAnnotation?.typeAnnotation)
        }
    }
  }
  return undefined
}

/** Classifies a TypeScript union type, preserving string-literal option unions. */
function classifyUnionType(
  types: readonly any[],
  typeDecls: ReadonlyMap<string, any>,
  visited: Set<string>
): IPropSpec {
  /** Non-nullish union branches. */
  const nonNull = types.filter(
    (b) => b?.type !== 'TSUndefinedKeyword' && b?.type !== 'TSNullKeyword'
  )
  if (nonNull.length === 0) return 'any'
  /** Collected string literal options when all branches are string literals. */
  const options: string[] = []
  for (const branch of nonNull) {
    if (branch?.type === 'TSLiteralType' && typeof branch.literal?.value === 'string')
      options.push(branch.literal.value)
    else break
  }
  if (options.length === nonNull.length) return { type: 'string', options }
  /** Shared primitive type across all union branches, if uniform. */
  let common: IPropType | undefined
  for (const branch of nonNull) {
    /** Branch classification spec. */
    const spec = classifyTypeNode(branch, typeDecls, visited)
    /** Normalized base prop type for the branch. */
    const base: IPropType =
      typeof spec === 'string'
        ? spec
        : spec.type === 'enum'
          ? 'string'
          : spec.type === 'arrayOf'
            ? 'array'
            : spec.type === 'model' || spec.type === 'shape'
              ? 'object'
              : spec.type
    if (common === undefined) common = base
    else if (common !== base) return 'any'
  }
  return common ?? 'any'
}

/** Classifies a TypeScript type AST node into a `definePart` `IPropSpec`. */
function classifyTypeNode(
  node: any,
  typeDecls: ReadonlyMap<string, any>,
  visited: Set<string>
): IPropSpec {
  if (!node) return 'any'
  if (node.type === 'TSParenthesizedType')
    return classifyTypeNode(node.typeAnnotation, typeDecls, visited)
  if (node.type === 'TSTypeOperator') {
    return node.typeAnnotation?.type === 'TSArrayType' ||
      node.typeAnnotation?.type === 'TSTupleType'
      ? 'array'
      : classifyTypeNode(node.typeAnnotation, typeDecls, visited)
  }
  if (node.type === 'TSStringKeyword') return 'string'
  if (node.type === 'TSNumberKeyword') return 'number'
  if (node.type === 'TSBooleanKeyword') return 'boolean'
  if (node.type === 'TSArrayType' || node.type === 'TSTupleType') return 'array'
  if (node.type === 'TSTypeLiteral' || node.type === 'TSObjectKeyword') return 'object'
  if (node.type === 'TSLiteralType') {
    /** Primitive JS type of the literal value. */
    const kind = typeof node.literal?.value
    return kind === 'string' || kind === 'number' || kind === 'boolean' ? kind : 'any'
  }
  if (node.type === 'TSUnionType') return classifyUnionType(node.types ?? [], typeDecls, visited)
  if (node.type !== 'TSTypeReference') return 'any'
  /** Referenced type identifier name. */
  const name = typeRefName(node.typeName)
  if (name === undefined) return 'any'
  if (ARRAY_TYPE_NAMES.has(name)) return 'array'
  if (OBJECT_TYPE_NAMES.has(name)) return 'object'
  /** Local type alias target, if declared in the same file. */
  const target = typeDecls.get(name)
  if (!target || visited.has(name)) return 'any'
  visited.add(name)
  /** Resolved spec from local type alias. */
  const result = classifyTypeNode(target, typeDecls, visited)
  visited.delete(name)
  return result
}

/**
 * Collects `TSPropertySignature` members from a props type node (resolving intersections and local
 * aliases).
 */
function collectPropMembers(
  typeNode: any,
  typeDecls: ReadonlyMap<string, any>,
  visited: Set<string>,
  out: any[]
): void {
  if (!typeNode) return
  if (typeNode.type === 'TSParenthesizedType')
    return collectPropMembers(typeNode.typeAnnotation, typeDecls, visited, out)
  if (typeNode.type === 'TSTypeLiteral') {
    for (const member of typeNode.members ?? []) out.push(member)
    return
  }
  if (typeNode.type === 'TSInterfaceBody') {
    for (const member of typeNode.body ?? []) out.push(member)
    return
  }
  if (typeNode.type === 'TSIntersectionType') {
    for (const part of typeNode.types ?? []) collectPropMembers(part, typeDecls, visited, out)
    return
  }
  if (typeNode.type !== 'TSTypeReference') return
  /** Referenced type identifier name. */
  const name = typeRefName(typeNode.typeName)
  if (name === undefined || name === 'IRootProps' || visited.has(name)) return
  /** Local declaration body matching `name`. */
  const target = typeDecls.get(name)
  if (!target) return
  visited.add(name)
  collectPropMembers(target, typeDecls, visited, out)
  visited.delete(name)
}

/**
 * Extracts component metadata, prop specs, event list, and container flag from React `.tsx` source
 * text.
 */
export function extractPartFromSource(source: string, filePath: string): IExtractedPart {
  const { program, errors } = parseSync(filePath, source)
  if (errors.length > 0)
    throw createHostError(
      HostErrorCode.PARSE_FAILED,
      hostErrorText.parseFailed(filePath, errors[0].message)
    )
  /** Discovered exported PascalCase React component. */
  const match = findExportedComponent(program)
  if (!match)
    throw createHostError(
      HostErrorCode.INVALID_DEFAULT_EXPORT,
      `${filePath}: no exported PascalCase React component found`
    )
  /** Local type alias and interface map for O(1) props lookup. */
  const typeDecls = collectTypeDecls(program)
  /**
   * Resolved props type AST node (explicit parameter type, or `I<Component>Props` /
   * `<Component>Props`).
   */
  const propsNode =
    match.propsTypeNode ??
    typeDecls.get(`I${match.name}Props`) ??
    typeDecls.get(`${match.name}Props`)
  /** Collected property signature AST nodes from the props type. */
  const members: any[] = []
  collectPropMembers(propsNode, typeDecls, new Set<string>(), members)

  /** Classified non-event, non-children domain props. */
  const props: Record<string, IPropSpec> = {}
  /** Extracted event names derived from `on<Event>` props. */
  const events: string[] = []
  /** Deduplication set for extracted event names. */
  const seenEvents = new Set<string>()
  /** True when `children` is declared on the props type. */
  let container = false

  for (const member of members) {
    if (member?.type !== 'TSPropertySignature' || member.computed) continue
    /** Static property identifier name. */
    const propName: string | undefined =
      member.key?.type === 'Identifier' ? member.key.name : member.key?.value
    if (typeof propName !== 'string' || ROOT_PROP_NAMES.has(propName)) continue
    if (propName === 'children') {
      container = true
      continue
    }
    if (/^on[A-Z]/.test(propName)) {
      /** Camel-cased event name without the `on` prefix. */
      const eventName = propName[2].toLowerCase() + propName.slice(3)
      if (!seenEvents.has(eventName)) {
        seenEvents.add(eventName)
        events.push(eventName)
      }
      continue
    }
    props[propName] = classifyTypeNode(
      member.typeAnnotation?.typeAnnotation,
      typeDecls,
      new Set<string>()
    )
  }

  /** Derived kebab-case part id. */
  const partId = toKebabCase(match.name)
  /** Complete `IPartConfig` matching `definePart` contract. */
  const config: IPartConfig = container
    ? { kind: 'part', component: match.name, container: true, props, events }
    : { kind: 'part', component: match.name, props, events }
  return { component: match.name, partId, props, events, container, config }
}

/** Formats one `IPropSpec` value as a single-quoted TypeScript literal. */
function formatPropSpec(spec: IPropSpec): string {
  if (typeof spec === 'string') return `'${spec}'`
  if ('options' in spec && spec.options !== undefined) {
    return `{ type: '${spec.type}', options: [${spec.options.map((opt: string) => `'${opt}'`).join(', ')}] }`
  }
  return JSON.stringify(spec)
}

/**
 * Renders a standalone `index.tsx` part module with `definePart(...)` added to the component
 * source.
 */
export function formatExtractedPartModule(
  source: string,
  extracted: IExtractedPart,
  defineImportPath: string,
  library?: string
): string {
  /** Import line inserted when the raw component does not already import `definePart`. */
  const importLine = `import { definePart } from '${defineImportPath.replace(/\\/g, '/')}'`
  /** Formatted `props` entries for `definePart`. */
  const propLines = Object.entries(extracted.props).map(
    ([k, v]) => `    ${k}: ${formatPropSpec(v)}`
  )
  /** Body lines inside `definePart({ ... })`. */
  const bodyLines = [
    ...(library !== undefined ? [`  library: '${library}',`] : []),
    `  component: '${extracted.component}',`,
    ...(extracted.container ? ['  container: true,'] : []),
    propLines.length > 0 ? `  props: {\n${propLines.join(',\n')}\n  },` : '  props: {},',
    `  events: [${extracted.events.map((e) => `'${e}'`).join(', ')}]`
  ]
  /** Source text trimmed of trailing whitespace. */
  const trimmed = source.trimEnd()
  /** Source with `definePart` import injected right after any leading file docblock. */
  const withImport = /\bdefinePart\b/.test(trimmed)
    ? trimmed
    : trimmed.startsWith('/**') && trimmed.includes('*/\n')
      ? trimmed.replace('*/\n', `*/\n${importLine}\n`)
      : `${importLine}\n${trimmed}`
  return `${withImport}\n\nexport default definePart({\n${bodyLines.join('\n')}\n})\n`
}

/** Infers plugin library name when `outputDir` resides under `plugins/<name>/parts/...`. */
function inferLibraryName(outputDir: string): string | undefined {
  /** Normalized POSIX path segments of `outputDir`. */
  const parts = resolve(outputDir).replace(/\\/g, '/').split('/')
  /** Index of `'plugins'` segment in the resolved path. */
  const idx = parts.lastIndexOf('plugins')
  return idx >= 0 && parts[idx + 1] && parts[idx + 2] === 'parts' ? parts[idx + 1] : undefined
}

/** Reads `inputFile`, extracts its `definePart` contract, and writes `<outputDir>/index.tsx`. */
export function extractPartToDir(
  inputFile: string,
  outputDir: string,
  library?: string
): { readonly outputFile: string; readonly extracted: IExtractedPart } {
  /** Absolute input `.tsx` path and output part directory. */
  const absInput = resolve(inputFile)
  const absOutDir = resolve(outputDir)
  /** Raw component UTF-8 source text. */
  let source: string
  try {
    source = readFileSync(absInput, 'utf8')
  } catch (error) {
    throw createHostError(HostErrorCode.UNIT_NOT_FOUND, `failed to read "${absInput}"`, error)
  }
  /** Extracted part metadata and prop/event specs. */
  const extracted = extractPartFromSource(source, absInput)
  /** Bare package specifier importing `definePart` from `@migaia/part-host`. */
  const importSpec = '@migaia/part-host'
  /** Destination `index.tsx` path inside `outputDir`. */
  const outputFile = join(absOutDir, 'index.tsx')
  mkdirSync(absOutDir, { recursive: true })
  writeFileSync(
    outputFile,
    formatExtractedPartModule(
      source,
      extracted,
      importSpec,
      library ?? inferLibraryName(absOutDir)
    ),
    'utf8'
  )
  return { outputFile, extracted }
}

/** CLI entry point for `bun framework/extract.ts <input.tsx> <output-dir> [--library <name>]`. */
function runCli(argv: readonly string[]): void {
  /** Positional arguments (`input.tsx`, `output-dir`) and optional `--library` value. */
  const positional: string[] = []
  let library: string | undefined
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--library' && argv[i + 1]) {
      library = argv[i + 1]
      i += 1
    } else {
      positional.push(argv[i])
    }
  }
  if (positional.length < 2) {
    console.error('Usage: bun framework/extract.ts <input.tsx> <output-dir> [--library <name>]')
    process.exit(1)
  }
  const { outputFile, extracted } = extractPartToDir(positional[0], positional[1], library)
  console.log(
    JSON.stringify({
      outputFile,
      component: extracted.component,
      partId: extracted.partId,
      container: extracted.container,
      props: extracted.props,
      events: extracted.events
    })
  )
}

if (import.meta.main) runCli(process.argv.slice(2))
