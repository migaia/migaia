/**
 * Unit-level contract checker (`framework/check-units.ts`): Validates runtime import boundaries
 * (allowing sibling `.tsx`/`.ts` sub-component files inside `parts/<name>/`), store `emit`/`source`
 * rules, and effect store/resource usage contracts.
 */
import { existsSync, readFileSync } from 'node:fs'
import { basename, dirname, relative, resolve } from 'node:path'
import { parseSync } from 'oxc-parser'
import type { IFinding } from './check.ts'
import {
  checkEffectErrors,
  checkPageTransactionStores,
  type IErrorCodeOwner
} from './check-errors.ts'
import { checkModelSchemaContract } from './check-fragments.ts'
import { checkResourceStreams } from './check-streams.ts'
import { isStreamOp } from './define.ts'
export { checkPageTransactionStores }
import { effectOperationProblem } from './check-step-targets.ts'
import { HostErrorCode } from './error-code.ts'
import { toRepoRelativePath, type ILocation } from './loc.ts'
import {
  parseStoreRead,
  resolveStoreId,
  unitKey,
  type IPage,
  type IProject,
  type IUnit
} from './scan.ts'
import { resolveProjectAlias } from './project-aliases.ts'
import { isRuntimeImportDeclaration } from './static-read.ts'
import { hostErrorText } from './text.ts'

/** Store methods classified as reads inside an effect module. */
const READ_METHODS = new Set(['get'])
/** Store methods classified as writes inside an effect module. */
const WRITE_METHODS = new Set(['set', 'update', 'setField', 'patch', 'dispatch', 'reset'])
/** Required methods on an external `source` store object (compile-time fixed 3-element tuple). */
const REQUIRED_SOURCE_METHODS = ['getState', 'setState', 'subscribe'] as const
/**
 * Kind folders that hold state or side effects; importing them directly from materials hides an
 * edge.
 */
const HIDDEN_EDGE = /\/(stores|resources|effects)\//
/** Package prefix of the editor-only studio runtime; only studio projects may import it. */
const STUDIO_RUNTIME_PACKAGE = '@migaia/part-plugin-studio'

/** Returns true when `projectRoot` contains generated per-unit TypeScript declarations. */
function hasGeneratedProjectTypes(projectRoot: string): boolean {
  return (
    existsSync(resolve(projectRoot, '.generated', 'project-types.d.ts')) ||
    existsSync(resolve(projectRoot, 'src', 'generated', 'project-types.d.ts')) ||
    existsSync(resolve(projectRoot, 'metadata', '.generated', 'project-types.d.ts'))
  )
}

/** Static property name of `a.b` or `a['b']`. */
function propName(node: any): string | undefined {
  if (node?.type !== 'MemberExpression') return undefined
  if (!node.computed && node.property?.type === 'Identifier') return node.property.name
  if (node.computed && node.property?.type === 'Literal' && typeof node.property.value === 'string')
    return node.property.value
  return undefined
}

/** Walks every AST node recursively in O(N) nodes. */
function walkAst(node: any, visit: (n: any) => void): void {
  if (node === null || typeof node !== 'object') return
  if (typeof node.type === 'string') visit(node)
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) {
      for (const item of value) walkAst(item, visit)
    } else if (value && typeof value === 'object') {
      walkAst(value, visit)
    }
  }
}

/** Group of handles an effect context carries. */
type IHandleGroup = 'stores' | 'resources'

/** What an expression stands for: a whole group, or the store or resource `name` in it. */
type IHandle = { readonly group: IHandleGroup; readonly name?: string }

/** Variables of an effect module that hold a handle or a handle group. */
type IHandleNames = ReadonlyMap<string, IHandle>

/** True for the two group names. */
function isHandleGroup(name: string | undefined): name is IHandleGroup {
  return name === 'stores' || name === 'resources'
}

/** Handle `node` stands for, directly (`ctx.stores.ui`) or through a variable. */
function handleOf(node: any, names: IHandleNames): IHandle | undefined {
  /** Expression without casts. */
  const expr = unwrapExpr(node)
  if (expr?.type === 'Identifier') return names.get(expr.name)
  /** Member read last. */
  const name = propName(expr)
  if (isHandleGroup(name)) return { group: name }
  /** Expression the member is read from. */
  const owner = unwrapExpr(expr?.object)
  /** Group it stands for; a chain is at most two members long, so this does not recurse. */
  const group = owner?.type === 'Identifier' ? names.get(owner.name) : groupMember(owner)
  if (name === undefined || group === undefined || group.name !== undefined) return undefined
  return { group: group.group, name }
}

/** Group read as the member `node` (`ctx.stores`), or undefined. */
function groupMember(node: any): IHandle | undefined {
  const name = propName(node)
  return isHandleGroup(name) ? { group: name } : undefined
}

/** Names the variables destructured by `pattern` from `group`, or from a context without one. */
function nameDestructured(
  pattern: any,
  group: IHandleGroup | undefined,
  names: Map<string, IHandle>
): void {
  for (const property of pattern.properties) {
    if (property.type !== 'Property' || property.computed) continue
    /** Destructured key. */
    const key = property.key?.name ?? property.key?.value
    if (typeof key !== 'string') continue
    /** Handle behind the key. */
    const handle = group !== undefined ? { group, name: key } : undefined
    if (handle === undefined && !isHandleGroup(key)) continue
    if (property.value?.type === 'Identifier')
      names.set(property.value.name, handle ?? { group: key as IHandleGroup })
    else if (handle === undefined && property.value?.type === 'ObjectPattern')
      nameDestructured(property.value, key as IHandleGroup, names)
  }
}

/** Collects the variables of an effect module that hold handles, in source order. */
function handleNames(program: any): IHandleNames {
  /** Variable name to the handle it holds. */
  const names = new Map<string, IHandle>()
  walkAst(program, (n) => {
    if (n.type === 'ObjectPattern') nameDestructured(n, undefined, names)
    if (n.type !== 'VariableDeclarator') return
    /** Handle the variable is initialized with. */
    const handle = handleOf(n.init, names)
    if (handle === undefined) return
    if (n.id?.type === 'Identifier') names.set(n.id.name, handle)
    else if (n.id?.type === 'ObjectPattern' && handle.name === undefined)
      nameDestructured(n.id, handle.group, names)
  })
  return names
}

/**
 * Collects `ctx.stores.<s>.<method>`, `ctx.resources.<r>.<op>`, and `ctx.features.<f>` references
 * in an effect module, also when a store or resource was first put in a variable.
 */
function effectUsage(program: any, names: IHandleNames) {
  /** Aggregated store, resource, and feature usage sets. */
  const used = {
    reads: new Set<string>(),
    writes: new Set<string>(),
    resources: new Set<string>(),
    /** Operations called, each as `<resource>.<operation>`. */
    operations: new Set<string>(),
    features: new Set<string>(),
    unknown: [] as string[]
  }
  walkAst(program, (n) => {
    if (n.type !== 'MemberExpression') return
    /** Direct parent property name for two-segment `ctx.features.<name>` access. */
    const directGroup = propName(n.object)
    /** Direct property name on `n`. */
    const directProp = propName(n)
    if (directGroup === 'features' && directProp !== undefined) {
      used.features.add(directProp)
    }
    /** Store or resource the member is read from. */
    const handle = handleOf(n.object, names)
    if (handle?.name === undefined) return
    if (handle.group === 'resources') {
      used.resources.add(handle.name)
      if (directProp !== undefined) used.operations.add(`${handle.name}.${directProp}`)
    } else if (directProp !== undefined) {
      if (READ_METHODS.has(directProp)) used.reads.add(handle.name)
      else if (WRITE_METHODS.has(directProp)) used.writes.add(handle.name)
      else used.unknown.push(`${handle.name}.${directProp}`)
    }
  })
  return used
}

/** Object type behind member `name` of object type `type`; undefined when it has none inline. */
function memberType(type: any, name: string): any {
  if (type?.type !== 'TSTypeLiteral') return undefined
  for (const member of type.members)
    if (member.type === 'TSPropertySignature' && member.key?.name === name)
      return member.typeAnnotation?.typeAnnotation
  return undefined
}

/**
 * Operations the context type of an effect names in its `resources`, each as
 * `<resource>.<operation>`. A resource passed on to a helper is called there, so this type is the
 * only place in the effect that says which operations are used.
 */
function typedOperations(program: any): Set<string> {
  /** Operations found. */
  const found = new Set<string>()
  walkAst(program, (n) => {
    /** Type of the context's `resources`. */
    const resources = memberType(n, 'resources')
    if (resources?.type !== 'TSTypeLiteral') return
    for (const resource of resources.members) {
      /** Type of one resource. */
      const operations = memberType(resources, resource.key?.name)
      if (operations?.type !== 'TSTypeLiteral') continue
      for (const operation of operations.members)
        if (operation.key?.name !== undefined)
          found.add(`${resource.key.name}.${operation.key.name}`)
    }
  })
  return found
}

/** Store and resource handles an effect passes on to helpers, which act through them. */
type IHandedHandles = {
  readonly stores: Set<string>
  readonly resources: Set<string>
  /** Whole `stores` (or the whole context) was passed on: any store may be used. */
  allStores: boolean
  /** Whole `resources` (or the whole context) was passed on: any resource may be used. */
  allResources: boolean
}

/** Records call argument `arg` in `handed` when it is a context, a handle group or one handle. */
function recordHanded(
  arg: any,
  contexts: ReadonlySet<string>,
  names: IHandleNames,
  handed: IHandedHandles
): void {
  if (arg?.type === 'Identifier' && contexts.has(arg.name)) {
    handed.allStores = true
    handed.allResources = true
    return
  }
  /** Handle or group the argument stands for. */
  const handle = handleOf(arg, names)
  if (handle === undefined) return
  if (handle.name !== undefined) handed[handle.group].add(handle.name)
  else if (handle.group === 'stores') handed.allStores = true
  else handed.allResources = true
}

/**
 * Collects the handles an effect passes as call arguments. A context is any identifier the effect
 * reads `.stores` or `.resources` from; passing it on hands over every handle.
 */
function handedHandles(program: any, names: IHandleNames): IHandedHandles {
  /** Identifiers used as an effect context. */
  const contexts = new Set<string>()
  /** Call arguments seen, judged once every context name is known. */
  const args: any[] = []
  walkAst(program, (n) => {
    if (n.type === 'MemberExpression' && n.object?.type === 'Identifier') {
      /** Member read from an identifier. */
      const name = propName(n)
      if (name === 'stores' || name === 'resources') contexts.add(n.object.name)
    }
    if (n.type === 'CallExpression' || n.type === 'NewExpression') args.push(...n.arguments)
  })
  /** Handles passed on. */
  const handed: IHandedHandles = {
    stores: new Set(),
    resources: new Set(),
    allStores: false,
    allResources: false
  }
  for (const arg of args) recordHanded(arg, contexts, names, handed)
  return handed
}

/**
 * Resolves a relative or absolute import specifier (an aliased one already mapped to its absolute
 * path) from `fromDir` to an existing file path.
 */
function resolveImportFile(fromDir: string, specifier: string): string | undefined {
  /** Candidate file paths covering explicit and omitted extensions. */
  const candidates = [
    resolve(fromDir, specifier),
    resolve(fromDir, `${specifier}.ts`),
    resolve(fromDir, `${specifier}.tsx`),
    resolve(fromDir, specifier, 'index.ts'),
    resolve(fromDir, specifier, 'index.tsx')
  ]
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  return undefined
}

/** True when `targetPath` resides inside `dirPath`. */
function isInsideDir(targetPath: string, dirPath: string): boolean {
  return targetPath === dirPath || targetPath.startsWith(`${dirPath}/`)
}

/**
 * True when `resolved` is a sibling helper/sub-component file inside a folder-based part unit
 * (`parts/<name>/`).
 */
function isPartFolderSibling(unit: IUnit, resolved: string): boolean {
  if (unit.kind !== 'part') return false
  /** Entry filename of the part unit (`index.tsx` or `index.ts` for folder-based parts). */
  const base = basename(unit.file)
  if (base !== 'index.tsx' && base !== 'index.ts') return false
  /** Owning directory `parts/<name>`. */
  const partDir = resolve(dirname(unit.file))
  return isInsideDir(resolved, partDir)
}

/** Checks whether a runtime import specifier inside a unit is allowed by the unit boundary rules. */
function checkRuntimeImport(
  project: IProject,
  unit: IUnit,
  specifier: string,
  findings: IFinding[]
): void {
  if (
    specifier.startsWith('@/components/ui/') ||
    specifier === '@/lib/utils' ||
    specifier === '@/lib/utils.ts'
  )
    return
  if (specifier.startsWith(STUDIO_RUNTIME_PACKAGE) && project.info.studio !== true) {
    findings.push({
      level: 'error',
      path: unit.path,
      message: hostErrorText.studioRuntimeForbidden(specifier)
    })
    return
  }
  /** File an alias of the project tsconfig maps the specifier to, if any. */
  const aliased = resolveProjectAlias(project.aliases, specifier)
  // Bare package specifiers (framework packages, plugins, libraries) are visible dependencies.
  if (
    aliased === undefined &&
    !specifier.startsWith('.') &&
    !specifier.startsWith('/') &&
    !specifier.startsWith('@/')
  )
    return

  if (aliased === undefined && specifier.startsWith('@/')) {
    findings.push({
      level: 'error',
      path: unit.path,
      message: hostErrorText.hiddenRuntimeImport(specifier)
    })
    return
  }

  /** Resolved absolute path of the imported local file. */
  const resolved = resolveImportFile(dirname(unit.file), aliased ?? specifier)
  if (resolved !== undefined) {
    for (const pluginRoot of project.pluginRoots) {
      if (isInsideDir(resolved, pluginRoot)) return
    }
    if (isPartFolderSibling(unit, resolved)) return
  }

  if (
    (unit.kind === 'effect' ||
      unit.kind === 'derive' ||
      unit.kind === 'part' ||
      unit.kind === 'layout' ||
      unit.kind === 'hook' ||
      unit.kind === 'helper') &&
    (HIDDEN_EDGE.test(`/${specifier}`) ||
      (aliased !== undefined && HIDDEN_EDGE.test(`/${relative(project.root, aliased)}`)))
  ) {
    findings.push({
      level: 'error',
      path: unit.path,
      message: `imports "${specifier}" directly; declare it in the config and use the injected context instead`
    })
    return
  }

  if (resolved === undefined || !project.unitFiles.has(resolved)) {
    findings.push({
      level: 'error',
      path: unit.path,
      message: hostErrorText.hiddenRuntimeImport(specifier)
    })
  }
}

/** Unwraps `as`, `satisfies`, `!`, and parentheses around an expression AST node. */
function unwrapExpr(node: any): any {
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

/** Collects statically declared property/method names from an ObjectExpression or ClassBody. */
function collectMemberNames(node: any): ReadonlySet<string> | undefined {
  if (node?.type === 'ObjectExpression') {
    /** Property key names declared on the object literal. */
    const keys = new Set<string>()
    for (const prop of node.properties ?? []) {
      if (prop.type === 'SpreadElement') return undefined
      if (prop.type === 'Property' && !prop.computed) {
        const name = prop.key?.type === 'Identifier' ? prop.key.name : prop.key?.value
        if (typeof name === 'string') keys.add(name)
      }
    }
    return keys
  }
  if (node?.type === 'ClassDeclaration' || node?.type === 'ClassExpression') {
    /** Method and property names declared on the class body. */
    const keys = new Set<string>()
    for (const member of node.body?.body ?? []) {
      if (member.computed) continue
      const name = member.key?.type === 'Identifier' ? member.key.name : member.key?.value
      if (typeof name === 'string') keys.add(name)
    }
    return keys
  }
  return undefined
}

/** Collects property names from a TypeScript type literal annotation (`{ getState... }`). */
function collectTypeMemberNames(typeNode: any): ReadonlySet<string> | undefined {
  if (typeNode?.type === 'TSTypeReference' && typeNode.typeName?.type === 'Identifier') {
    if (typeNode.typeName.name === 'IExternalStore') return new Set(REQUIRED_SOURCE_METHODS)
  }
  if (typeNode?.type === 'TSTypeLiteral') {
    /** Property/method signature names inside the TS type literal. */
    const keys = new Set<string>()
    for (const member of typeNode.members ?? []) {
      if (member.computed) continue
      const name = member.key?.type === 'Identifier' ? member.key.name : member.key?.value
      if (typeof name === 'string') keys.add(name)
    }
    return keys
  }
  return undefined
}

/**
 * Finds the return ObjectExpression of a local function declaration if it has a single object
 * return.
 */
function findReturnedObjectKeys(fnNode: any): ReadonlySet<string> | undefined {
  /** Function body node. */
  const body = fnNode?.body
  if (!body) return undefined
  if (body.type !== 'BlockStatement') return collectMemberNames(unwrapExpr(body))
  for (const stmt of body.body ?? []) {
    if (stmt.type === 'ReturnStatement' && stmt.argument) {
      return collectMemberNames(unwrapExpr(stmt.argument))
    }
  }
  return undefined
}

/** Statically checks that a store's `source` export exposes `getState`, `setState`, and `subscribe`. */
function checkStoreSourceExport(
  program: any,
  unit: IUnit,
  exportName: string,
  findings: IFinding[]
): void {
  /** Map of top-level class and function declarations in the file for O(1) resolution. */
  const topDecls = new Map<string, any>()
  /** Exported variable declarator matching `exportName`. */
  let declarator: any
  for (const stmt of program.body ?? []) {
    /** Unwrapped declaration for both exported and local top-level statements. */
    const decl = stmt.type === 'ExportNamedDeclaration' ? stmt.declaration : stmt
    if (
      (decl?.type === 'ClassDeclaration' || decl?.type === 'FunctionDeclaration') &&
      decl.id?.name
    ) {
      topDecls.set(decl.id.name, decl)
    }
    if (decl?.type === 'VariableDeclaration') {
      for (const v of decl.declarations ?? []) {
        if (v.id?.type === 'Identifier') {
          topDecls.set(v.id.name, v)
          if (stmt.type === 'ExportNamedDeclaration' && v.id.name === exportName) declarator = v
        }
      }
    }
    if (stmt.type === 'ExportNamedDeclaration' && stmt.specifiers) {
      for (const spec of stmt.specifiers) {
        const exported = spec.exported?.name ?? spec.exported?.value
        if (exported === exportName && spec.local?.name) declarator = topDecls.get(spec.local.name)
      }
    }
  }

  if (declarator === undefined) {
    findings.push({
      level: 'error',
      path: unit.path,
      message: hostErrorText.storeSourceInvalid(exportName, REQUIRED_SOURCE_METHODS)
    })
    return
  }

  /** Known member names derived from object literal, class, factory return, or explicit type. */
  let members: ReadonlySet<string> | undefined
  if (declarator.id?.typeAnnotation?.typeAnnotation) {
    members = collectTypeMemberNames(declarator.id.typeAnnotation.typeAnnotation)
  }
  if (members === undefined && declarator.init) {
    /** Unwrapped initializer expression. */
    const init = unwrapExpr(declarator.init)
    members = collectMemberNames(init)
    if (
      members === undefined &&
      init?.type === 'NewExpression' &&
      init.callee?.type === 'Identifier'
    ) {
      members = collectMemberNames(topDecls.get(init.callee.name))
    }
    if (
      members === undefined &&
      init?.type === 'CallExpression' &&
      init.callee?.type === 'Identifier'
    ) {
      const factoryDecl = topDecls.get(init.callee.name)
      if (factoryDecl?.type === 'FunctionDeclaration') members = findReturnedObjectKeys(factoryDecl)
      else if (factoryDecl?.init) members = findReturnedObjectKeys(unwrapExpr(factoryDecl.init))
    }
  }
  if (members === undefined) {
    findings.push({
      level: 'error',
      path: unit.path,
      message: hostErrorText.storeSourceInvalid(exportName, REQUIRED_SOURCE_METHODS)
    })
    return
  }

  /** Missing required external store methods (compile-time 3-element loop). */
  const missing: string[] = []
  for (const method of REQUIRED_SOURCE_METHODS) {
    if (!members.has(method)) missing.push(method)
  }
  if (missing.length > 0) {
    findings.push({
      level: 'error',
      path: unit.path,
      message: hostErrorText.storeSourceInvalid(exportName, missing)
    })
  }
}

/** Collects top-level store keys accessed via the first parameter of a derive compute function. */
function deriveStoreReads(program: any, computeName: string): ReadonlySet<string> {
  /** Store keys read from the derive's first parameter. */
  const used = new Set<string>()
  /** Target function/arrow AST node for `computeName`. */
  let fnNode: any
  for (const stmt of program.body ?? []) {
    const decl = stmt.type === 'ExportNamedDeclaration' ? stmt.declaration : stmt
    if (decl?.type === 'FunctionDeclaration' && decl.id?.name === computeName) {
      fnNode = decl
      break
    }
    if (decl?.type === 'VariableDeclaration') {
      for (const v of decl.declarations ?? []) {
        if (v.id?.type === 'Identifier' && v.id.name === computeName && v.init) {
          fnNode = unwrapExpr(v.init)
          break
        }
      }
      if (fnNode !== undefined) break
    }
  }
  const firstParam = fnNode?.params?.[0]
  if (firstParam === undefined) return used
  if (firstParam.type === 'ObjectPattern') {
    for (const prop of firstParam.properties ?? []) {
      if (prop.type === 'Property' && !prop.computed) {
        const key = prop.key?.type === 'Identifier' ? prop.key.name : prop.key?.value
        if (typeof key === 'string') used.add(key)
      }
    }
    return used
  }
  if (firstParam.type === 'Identifier' && typeof firstParam.name === 'string') {
    const paramName = firstParam.name
    walkAst(fnNode.body, (n) => {
      if (
        n.type === 'MemberExpression' &&
        n.object?.type === 'Identifier' &&
        n.object.name === paramName
      ) {
        const key = propName(n)
        if (key !== undefined) used.add(key)
      }
    })
  }
  return used
}

/** Checks that a derive unit declares every store it reads in its compute function. */
function checkDeriveUnit(project: IProject, unit: IUnit, program: any, findings: IFinding[]): void {
  if (unit.config.kind !== 'derive') return
  /** Declared store ids extracted from `reads` entries. */
  const declared = new Set<string>()
  for (const entry of unit.config.reads) {
    const { store } = parseStoreRead(entry)
    declared.add(store)
    const resolved = resolveStoreId(project, store)
    if (resolved.status === 'missing') {
      findings.push({
        level: 'error',
        path: unit.path,
        message: `[${HostErrorCode.UNIT_NOT_FOUND}] derive reads "${entry}": ${hostErrorText.unitNotFound('store', store)}`
      })
    } else if (resolved.status === 'ambiguous') {
      findings.push({
        level: 'error',
        path: unit.path,
        message: `[${HostErrorCode.AMBIGUOUS_UNIT_ID}] derive reads "${entry}": ${hostErrorText.ambiguousUnitId('store', store, resolved.candidates)}`
      })
    }
  }
  for (const store of deriveStoreReads(program, unit.config.compute)) {
    if (!declared.has(store)) {
      const loc: ILocation = {
        file: toRepoRelativePath(unit.file, project.root),
        line: unit.defineLoc?.line ?? 1
      }
      findings.push({
        level: 'error',
        path: unit.path,
        code: HostErrorCode.CONTRACT_DRIFT,
        address: unitKey('derive', unit.id),
        loc,
        related: [unitKey('store', store)],
        fix: {
          command: 'set-unit-config',
          payload: {
            address: unitKey('derive', unit.id),
            kind: 'derive',
            id: unit.id,
            merge: true,
            config: { reads: [...unit.config.reads, store] }
          }
        },
        message: `derive reads store "${store}" but does not declare it in reads`
      })
    }
  }
}

/** Checks project/library part props for undocumented `any` types. */
function checkPartPropSpecs(project: IProject, unit: IUnit, findings: IFinding[]): void {
  if (unit.config.kind !== 'part' || unit.origin === 'plugin') return
  const file = toRepoRelativePath(unit.file, project.root)
  const line = unit.configKeyLocs?.get('props')?.line ?? unit.defineLoc?.line ?? 1
  for (const [propName, spec] of Object.entries(unit.config.props)) {
    const isRawAny = spec === 'any'
    const isUndocAny =
      typeof spec === 'object' &&
      spec !== null &&
      spec.type === 'any' &&
      (!('reason' in spec) || typeof spec.reason !== 'string' || spec.reason.trim().length === 0)
    if (isRawAny || isUndocAny) {
      findings.push({
        level: 'warning',
        path: unit.path,
        code: HostErrorCode.PROP_ANY_FORBIDDEN,
        address: `part:${unit.id}#prop.${propName}`,
        loc: { file, line },
        message: hostErrorText.propAnyForbidden(unit.id, propName)
      })
    }
  }
}

/**
 * Checks one unit module for syntax, hidden runtime imports, store `emit`/`source`, and effect
 * contracts.
 */
export function checkUnit(
  project: IProject,
  unit: IUnit,
  findings: IFinding[],
  errorIndex?: ReadonlyMap<string, IErrorCodeOwner>
): void {
  /** UTF-8 source text of the unit file. */
  const source = readFileSync(unit.file, 'utf8')
  const { program, errors } = parseSync(unit.file, source)
  if (errors.length > 0) {
    findings.push({ level: 'error', path: unit.path, message: `parse error: ${errors[0].message}` })
    return
  }

  for (const statement of (program as any).body) {
    if (isRuntimeImportDeclaration(statement) && typeof statement.source?.value === 'string') {
      checkRuntimeImport(project, unit, statement.source.value, findings)
    }
  }

  if (unit.config.kind === 'store') {
    const c = unit.config
    if (c.emit !== undefined && c.source !== undefined) {
      findings.push({
        level: 'error',
        path: unit.path,
        message: hostErrorText.storeConflictEmitSource(unit.path)
      })
    }
    if (c.emit !== undefined && !project.pluginRegistry.storeEmitters.has(c.emit)) {
      findings.push({
        level: 'error',
        path: unit.path,
        message: `[${HostErrorCode.UNKNOWN_PLUGIN_EXTENSION}] ${hostErrorText.unknownPluginExtension('store emit', c.emit, [...project.pluginRegistry.storeEmitters.keys()])}`
      })
    }
    if (c.source !== undefined) checkStoreSourceExport(program, unit, c.source, findings)
    return
  }

  if (unit.config.kind === 'resource') {
    if (
      unit.config.emit !== undefined &&
      !project.pluginRegistry.resourceEmitters.has(unit.config.emit)
    ) {
      findings.push({
        level: 'error',
        path: unit.path,
        message: `[${HostErrorCode.UNKNOWN_PLUGIN_EXTENSION}] ${hostErrorText.unknownPluginExtension('resource emit', unit.config.emit, [...project.pluginRegistry.resourceEmitters.keys()])}`
      })
    }
    checkResourceStreams(unit, unit.config, findings)
    /** Cached per-store field Sets for O(1) `resetPageOn` field membership checks. */
    const shapeSets = new Map<string, ReadonlySet<string>>()
    for (const entry of unit.config.paginate?.resetPageOn ?? []) {
      /** Parsed `<store>.<field>` target in `paginate.resetPageOn`. */
      const { store, field } = parseStoreRead(entry)
      /** Resolved store unit for `store`. */
      const resolved = resolveStoreId(project, store)
      if (resolved.status === 'missing') {
        findings.push({
          level: 'error',
          path: unit.path,
          message: `[${HostErrorCode.UNIT_NOT_FOUND}] paginate.resetPageOn "${entry}": ${hostErrorText.unitNotFound('store', store)}`
        })
      } else if (resolved.status === 'ambiguous') {
        findings.push({
          level: 'error',
          path: unit.path,
          message: `[${HostErrorCode.AMBIGUOUS_UNIT_ID}] paginate.resetPageOn "${entry}": ${hostErrorText.ambiguousUnitId('store', store, resolved.candidates)}`
        })
      } else if (field !== undefined && field.length > 0) {
        /** Cached Set of known initial field keys of the target store. */
        let shapeSet = shapeSets.get(resolved.unit.id)
        if (shapeSet === undefined) {
          shapeSet = new Set(project.storeShapes.get(resolved.unit.id) ?? [])
          shapeSets.set(resolved.unit.id, shapeSet)
        }
        /** Top-level field segment before any nested dot path. */
        const topField = field.split('.')[0]
        if (shapeSet.size > 0 && !shapeSet.has(topField)) {
          findings.push({
            level: 'error',
            path: unit.path,
            message: `[${HostErrorCode.UNIT_NOT_FOUND}] paginate.resetPageOn "${entry}": store "${store}" has no field "${topField}"`
          })
        }
      }
    }
    return
  }

  if (unit.config.kind === 'context') {
    if (
      unit.config.emit !== undefined &&
      !project.pluginRegistry.contextEmitters.has(unit.config.emit)
    ) {
      findings.push({
        level: 'error',
        path: unit.path,
        message: `[${HostErrorCode.UNKNOWN_PLUGIN_EXTENSION}] ${hostErrorText.unknownPluginExtension('context emit', unit.config.emit, [...project.pluginRegistry.contextEmitters.keys()])}`
      })
    }
    return
  }

  if (unit.config.kind === 'model') {
    checkModelSchemaContract(project, unit, program, findings)
    return
  }

  if (unit.config.kind === 'derive') {
    checkDeriveUnit(project, unit, program, findings)
    return
  }

  if (unit.config.kind === 'part') {
    checkPartPropSpecs(project, unit, findings)
    return
  }

  if (unit.config.kind === 'hook') {
    /** Variables holding stores and resources. */
    const handleVariables = handleNames(program)
    const used = effectUsage(program, handleVariables)
    const hookFile = toRepoRelativePath(unit.file, project.root)
    const hookLine = unit.defineLoc?.line ?? 1
    for (const s of [...used.reads, ...used.writes]) {
      findings.push({
        level: 'error',
        path: unit.path,
        code: HostErrorCode.CONTRACT_DRIFT,
        address: unitKey('hook', unit.id),
        loc: { file: hookFile, line: hookLine },
        related: [unitKey('store', s)],
        message: `hook accesses store "${s}" directly; pass values via hook args instead`
      })
    }
    return
  }

  if (unit.config.kind !== 'effect') return
  const c = unit.config
  /** Exact source location of this effect unit for machine-actionable findings. */
  const effectLoc: ILocation = {
    file: toRepoRelativePath(unit.file, project.root),
    line: unit.exportLocs?.get(c.run)?.line ?? unit.defineLoc?.line ?? 1
  }
  const effectAddress = unitKey('effect', unit.id)
  /** Declared read store Set for O(1) lookups. */
  const readSet = new Set(c.reads)
  /** Declared write store Set for O(1) lookups. */
  const writeSet = new Set(c.writes)
  /** Declared resource Set for O(1) lookups. */
  const resourceSet = new Set(c.resources)
  /** Declared feature Set for O(1) lookups. */
  const featureSet = new Set(c.features ?? [])
  /** Variables holding stores and resources. */
  const handleVariables = handleNames(program)
  /** Actual store, resource, and feature accesses found in the AST. */
  const used = effectUsage(program, handleVariables)
  /** Handles passed on to helpers, which may use them. */
  const handed = handedHandles(program, handleVariables)

  for (const s of used.reads) {
    if (!readSet.has(s) && !writeSet.has(s)) {
      findings.push({
        level: 'error',
        path: unit.path,
        code: HostErrorCode.CONTRACT_DRIFT,
        address: effectAddress,
        loc: effectLoc,
        related: [unitKey('store', s)],
        fix: {
          command: 'set-unit-config',
          payload: {
            address: effectAddress,
            kind: 'effect',
            id: unit.id,
            merge: true,
            config: { reads: [...c.reads, s] }
          }
        },
        message: `reads store "${s}" but does not declare it`
      })
    }
  }
  for (const s of used.writes) {
    if (!writeSet.has(s)) {
      findings.push({
        level: 'error',
        path: unit.path,
        code: HostErrorCode.CONTRACT_DRIFT,
        address: effectAddress,
        loc: effectLoc,
        related: [unitKey('store', s)],
        fix: {
          command: 'set-unit-config',
          payload: {
            address: effectAddress,
            kind: 'effect',
            id: unit.id,
            merge: true,
            config: { writes: [...c.writes, s] }
          }
        },
        message: `writes store "${s}" but does not declare it in writes`
      })
    }
  }
  for (const r of used.resources) {
    if (!resourceSet.has(r)) {
      findings.push({
        level: 'error',
        path: unit.path,
        code: HostErrorCode.CONTRACT_DRIFT,
        address: effectAddress,
        loc: effectLoc,
        related: [unitKey('resource', r)],
        fix: {
          command: 'set-unit-config',
          payload: {
            address: effectAddress,
            kind: 'effect',
            id: unit.id,
            merge: true,
            config: { resources: [...c.resources, r] }
          }
        },
        message: `calls resource "${r}" but does not declare it`
      })
    }
  }
  for (const reference of new Set([...used.operations, ...typedOperations(program)])) {
    /** Problem of an operation the resource does not have. */
    const problem = effectOperationProblem(project, reference)
    if (problem === undefined) continue
    findings.push({
      level: 'error',
      path: unit.path,
      code: HostErrorCode.RESOURCE_OP_UNKNOWN,
      address: effectAddress,
      loc: effectLoc,
      related: [unitKey('resource', reference.slice(0, reference.indexOf('.')))],
      message: problem
    })
  }
  for (const f of used.features) {
    if (!featureSet.has(f)) {
      findings.push({
        level: 'error',
        path: unit.path,
        code: HostErrorCode.CONTRACT_DRIFT,
        address: effectAddress,
        loc: effectLoc,
        fix: {
          command: 'set-unit-config',
          payload: {
            address: effectAddress,
            kind: 'effect',
            id: unit.id,
            merge: true,
            config: { features: [...(c.features ?? []), f] }
          }
        },
        message: `uses feature "${f}" but does not declare it`
      })
    }
  }
  for (const s of c.reads) {
    if (handed.allStores || handed.stores.has(s)) continue
    if (!used.reads.has(s) && !used.writes.has(s)) {
      findings.push({
        level: 'warning',
        path: unit.path,
        code: HostErrorCode.CONTRACT_DRIFT,
        address: effectAddress,
        loc: effectLoc,
        related: [unitKey('store', s)],
        fix: {
          command: 'set-unit-config',
          payload: {
            address: effectAddress,
            kind: 'effect',
            id: unit.id,
            merge: true,
            config: { reads: c.reads.filter((item) => item !== s) }
          }
        },
        message: `declares read of store "${s}" but never uses it`
      })
    }
  }
  for (const s of c.writes) {
    if (handed.allStores || handed.stores.has(s)) continue
    if (!used.writes.has(s)) {
      findings.push({
        level: 'warning',
        path: unit.path,
        code: HostErrorCode.CONTRACT_DRIFT,
        address: effectAddress,
        loc: effectLoc,
        related: [unitKey('store', s)],
        fix: {
          command: 'set-unit-config',
          payload: {
            address: effectAddress,
            kind: 'effect',
            id: unit.id,
            merge: true,
            config: { writes: c.writes.filter((item) => item !== s) }
          }
        },
        message: `declares write of store "${s}" but never writes it`
      })
    }
  }
  for (const r of c.resources) {
    if (handed.allResources || handed.resources.has(r)) continue
    if (!used.resources.has(r)) {
      findings.push({
        level: 'warning',
        path: unit.path,
        message: `declares resource "${r}" but never calls it`
      })
    }
  }
  for (const f of c.features ?? []) {
    if (!used.features.has(f)) {
      findings.push({
        level: 'warning',
        path: unit.path,
        message: `declares feature "${f}" but never uses it`
      })
    }
  }
  if (errorIndex !== undefined) {
    checkEffectErrors(unit, program, errorIndex, findings)
  }
  if (
    unit.origin === 'project' &&
    hasGeneratedProjectTypes(project.root) &&
    /\bIEffectContext\b/.test(readFileSync(unit.file, 'utf8'))
  ) {
    findings.push({
      level: 'error',
      path: unit.path,
      code: HostErrorCode.GENERIC_EFFECT_CONTEXT,
      address: effectAddress,
      loc: effectLoc,
      message: hostErrorText.genericEffectContext(unit.id)
    })
  }
}

/**
 * Validates router extra fields on a page definition:
 *
 * - `page.loader`: `<resourceId>.<op>` pointing to a declared resource read operation;
 * - `page.action`: existing `effect` unit;
 * - `page.guard`: existing `effect` unit;
 * - `page.leaveGuard`: existing `effect` unit or `<store>.<field>` store binding.
 */
export function checkPageRouterExtras(project: IProject, page: IPage, findings: IFinding[]): void {
  if (page.loader !== undefined) {
    /** Index of the `.` separator in `<resourceId>.<op>`. */
    const dot = page.loader.indexOf('.')
    /** Resource unit id segment. */
    const resId = dot > 0 ? page.loader.slice(0, dot) : ''
    /** Operation name segment. */
    const op = dot > 0 ? page.loader.slice(dot + 1) : ''
    /** Referenced resource unit, if found. */
    const resUnit = resId.length > 0 ? project.units.get(unitKey('resource', resId)) : undefined
    if (dot <= 0 || op.length === 0 || resUnit?.config.kind !== 'resource') {
      findings.push({
        level: 'error',
        path: page.path,
        message: `[${HostErrorCode.INVALID_ROUTE_EXTRA}] page.loader "${page.loader}" must reference an existing "<resourceId>.<op>"`
      })
    } else if (
      !(op in resUnit.config.operations) ||
      isStreamOp(resUnit.config, op) ||
      (resUnit.config.reads !== undefined && !resUnit.config.reads.includes(op))
    ) {
      findings.push({
        level: 'error',
        path: page.path,
        message: `[${HostErrorCode.INVALID_ROUTE_EXTRA}] page.loader "${page.loader}" references unknown or non-read operation "${op}" on resource "${resId}"`
      })
    }
  }
  if (page.action !== undefined && !project.units.has(unitKey('effect', page.action))) {
    findings.push({
      level: 'error',
      path: page.path,
      message: `[${HostErrorCode.INVALID_ROUTE_EXTRA}] page.action references unknown effect "${page.action}"`
    })
  }
  if (page.guard !== undefined && !project.units.has(unitKey('effect', page.guard))) {
    findings.push({
      level: 'error',
      path: page.path,
      message: `[${HostErrorCode.INVALID_ROUTE_EXTRA}] page.guard references unknown effect "${page.guard}"`
    })
  }
  if (page.leaveGuard !== undefined) {
    if (project.units.has(unitKey('effect', page.leaveGuard))) return
    /** Parsed `<store>.<field>` target when `leaveGuard` is a store field reference. */
    const { store, field } = parseStoreRead(page.leaveGuard)
    /** Known initial keys of `store`, if statically available. */
    const shape = project.storeShapes.get(store)
    if (
      field === undefined ||
      field.length === 0 ||
      !project.units.has(unitKey('store', store)) ||
      (shape !== undefined && shape.length > 0 && !shape.includes(field))
    ) {
      findings.push({
        level: 'error',
        path: page.path,
        message: `[${HostErrorCode.INVALID_ROUTE_EXTRA}] page.leaveGuard "${page.leaveGuard}" must reference an existing effect or "<store>.<field>"`
      })
    }
  }
}
