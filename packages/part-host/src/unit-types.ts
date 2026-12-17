/**
 * Reads the type shape of a store, derive, resource or model unit from its source, without the
 * TypeScript compiler. A store's shape is its `initial` export's annotation (else the literal's own
 * shape); a derive's shape is its compute function's declared return type (else the literal shape
 * of what it returns); a resource's shape has one field per operation, the operation's declared
 * return type with `Promise` unwrapped; a model's shape is its declared field types. Type aliases
 * declared in the unit file, or imported from a relative path or through a project tsconfig path
 * alias, are resolved. Anything else is `unknown`. Node only (reads files and parses with
 * `oxc-parser`).
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { parseSync } from 'oxc-parser'
import type { IBindingSourceUnit } from './binding-sources.ts'
import { StreamFold, type IResourceStreamConfig } from './define.ts'
import { extractUnitMessageCatalogs } from './messages.ts'
import { resolveProjectAlias, type IProjectAliases } from './project-aliases.ts'
import type { IProject, IUnit } from './scan-types.ts'
import { UNKNOWN_SHAPE, type ITypeShape } from './type-shape.ts'

/** Loose oxc AST node. */
type INode = { readonly type: string; readonly [key: string]: unknown }

/** Type facts of one parsed module. */
type IModuleTypes = {
  readonly file: string
  /** Type alias and interface declarations by name. */
  readonly aliases: ReadonlyMap<string, INode>
  /** Absolute file of each name imported from a relative path. */
  readonly imports: ReadonlyMap<string, string>
  /** Top-level `const` declarators and function declarations by name. */
  readonly values: ReadonlyMap<string, INode>
}

/** Shapes of the names in scope of an expression (typed function parameters). */
type IScope = ReadonlyMap<string, ITypeShape>

/** Model field types that map to a primitive shape. */
const MODEL_PRIMITIVES: Readonly<Record<string, ITypeShape>> = {
  string: { kind: 'string' },
  number: { kind: 'number' },
  boolean: { kind: 'boolean' },
  date: { kind: 'string' },
  array: { kind: 'array', item: UNKNOWN_SHAPE },
  object: { kind: 'object', fields: {} }
}

/** Binary operators whose result is a boolean. */
const COMPARISON_OPERATORS = new Set([
  '===',
  '!==',
  '==',
  '!=',
  '<',
  '>',
  '<=',
  '>=',
  'in',
  'instanceof'
])

/** Type name the runtime gives one delivered stream event; labels `append` data in pickers. */
const STREAM_EVENT_TYPE = 'IStreamEvent'

/** Generic wrappers whose single type argument is the shape itself. */
const TRANSPARENT_WRAPPERS = new Set(['Readonly', 'Promise'])

/** Generic list types whose single type argument is the item. */
const LIST_TYPES = new Set(['Array', 'ReadonlyArray'])

/** Empty scope for expressions outside any typed function. */
const NO_SCOPE: IScope = new Map()

/** Child node `key` of `node`, or undefined. */
function child(node: INode | undefined, key: string): INode | undefined {
  /** Raw child value. */
  const value = node?.[key]
  return value !== null && typeof value === 'object' ? (value as INode) : undefined
}

/** Child node list `key` of `node`. */
function children(node: INode | undefined, key: string): readonly INode[] {
  /** Raw child value. */
  const value = node?.[key]
  return Array.isArray(value) ? (value as INode[]) : []
}

/** Name of an identifier or string-literal key node. */
function keyName(node: INode | undefined): string | undefined {
  if (node?.type === 'Identifier') return String(node.name)
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value
  return undefined
}

/** Type annotation inside a `TSTypeAnnotation` wrapper, when present. */
function annotation(node: INode | undefined): INode | undefined {
  return child(child(node, 'typeAnnotation'), 'typeAnnotation')
}

/**
 * Records one top-level statement of a module into `facts`. Imports are followed when relative or
 * mapped by a project tsconfig alias (`pathAliases`).
 */
function recordStatement(
  statement: INode,
  file: string,
  facts: { aliases: Map<string, INode>; imports: Map<string, string>; values: Map<string, INode> },
  pathAliases: IProjectAliases | undefined
): void {
  if (statement.type === 'ImportDeclaration') {
    /** Import specifier text. */
    const spec = String(child(statement, 'source')?.value ?? '')
    /** File a project alias maps the specifier to. */
    const aliased = resolveProjectAlias(pathAliases, spec)
    if (aliased === undefined && !spec.startsWith('.')) return
    /** Absolute imported file. */
    const target = aliased ?? resolve(dirname(file), spec)
    for (const specifier of children(statement, 'specifiers'))
      facts.imports.set(String(child(specifier, 'local')?.name), target)
    return
  }
  /** Declaration behind an optional `export`. */
  const declaration =
    statement.type === 'ExportNamedDeclaration' ? child(statement, 'declaration') : statement
  if (declaration === undefined) return
  if (
    declaration.type === 'TSTypeAliasDeclaration' ||
    declaration.type === 'TSInterfaceDeclaration'
  ) {
    facts.aliases.set(String(child(declaration, 'id')?.name), declaration)
  } else if (declaration.type === 'FunctionDeclaration') {
    facts.values.set(String(child(declaration, 'id')?.name), declaration)
  } else if (declaration.type === 'VariableDeclaration') {
    for (const declarator of children(declaration, 'declarations')) {
      /** Declared name. */
      const name = keyName(child(declarator, 'id'))
      if (name !== undefined) facts.values.set(name, declarator)
    }
  }
}

/**
 * Parses `file` into its type facts; undefined when the parser reports errors (the project scan
 * reports parse failures of unit files itself).
 */
function readModuleTypes(
  file: string,
  pathAliases: IProjectAliases | undefined
): IModuleTypes | undefined {
  /** Collected facts. */
  const facts = { file, aliases: new Map(), imports: new Map(), values: new Map() }
  /** Parse result. */
  const parsed = parseSync(file, readFileSync(file, 'utf8'))
  if (parsed.errors.length > 0) return undefined
  /** Parsed program. */
  const program = parsed.program as unknown as INode
  for (const statement of children(program, 'body'))
    recordStatement(statement, file, facts, pathAliases)
  return facts
}

/** Literal shape of a primitive literal node. */
function literalShape(node: INode): ITypeShape {
  if (typeof node.value === 'string') return { kind: 'string' }
  if (typeof node.value === 'number') return { kind: 'number' }
  if (typeof node.value === 'boolean') return { kind: 'boolean' }
  return UNKNOWN_SHAPE
}

/** Text of a literal type for a union label (`'new'`, `3`, `true`). */
function literalTypeText(node: INode): string | undefined {
  /** Literal inside the literal type. */
  const literal = child(node, 'literal')
  if (literal === undefined) return undefined
  return typeof literal.value === 'string' ? `'${literal.value}'` : String(literal.raw)
}

/**
 * Reads type shapes of units from their source files. One reader parses each file once, so the scan
 * of a project parses every unit and every imported type file at most once.
 */
export class UnitTypeReader {
  /** Parsed modules by absolute file. */
  readonly #modules = new Map<string, IModuleTypes | undefined>()

  /** Alias names being resolved (`<file>#<name>`); a recursive alias resolves to `unknown`. */
  readonly #resolving = new Set<string>()

  /** Path aliases of the project whose units are read; imports through them are followed. */
  readonly #pathAliases: IProjectAliases | undefined

  /** Creates a reader following imports through the project path aliases `pathAliases`. */
  constructor(pathAliases?: IProjectAliases) {
    this.#pathAliases = pathAliases
  }

  /** Shape of `unit`, or undefined for unit kinds with no data shape. */
  readUnit(unit: IUnit): ITypeShape | undefined {
    /** Unit config. */
    const config = unit.config as Record<string, unknown>
    if (unit.kind === 'model') return this.#modelShape(config.fields)
    if (unit.kind === 'store' && typeof config.initial === 'string')
      return this.#valueShape(unit.file, config.initial)
    if (unit.kind === 'derive' && typeof config.compute === 'string')
      return this.#returnShape(unit.file, config.compute)
    if (unit.kind === 'resource')
      return this.#resourceShape(unit.file, config.operations, config.streams)
    return undefined
  }

  /** Parsed module of `file`, or undefined when it does not exist or does not parse. */
  #module(file: string): IModuleTypes | undefined {
    if (this.#modules.has(file)) return this.#modules.get(file)
    /** Parsed facts; a missing file, or one the parser rejects, has none. */
    const facts = existsSync(file) ? readModuleTypes(file, this.#pathAliases) : undefined
    this.#modules.set(file, facts)
    return facts
  }

  /** Shape of a model's declared `fields`. */
  #modelShape(fields: unknown): ITypeShape {
    /** Field shapes by name. */
    const out: Record<string, ITypeShape> = {}
    for (const [name, spec] of Object.entries((fields ?? {}) as Record<string, { type?: string }>))
      out[name] = MODEL_PRIMITIVES[spec.type ?? ''] ?? UNKNOWN_SHAPE
    return { kind: 'object', fields: out }
  }

  /** Shape of the exported value `name` of `file`: its annotation, else its initializer. */
  #valueShape(file: string, name: string): ITypeShape {
    /** Module of the unit. */
    const mod = this.#module(file)
    /** Declarator of the value. */
    const declarator = mod?.values.get(name)
    if (mod === undefined || declarator === undefined) return UNKNOWN_SHAPE
    /** Declared type of the value. */
    const declared = annotation(child(declarator, 'id'))
    if (declared !== undefined) return this.#typeShape(declared, mod)
    /** Initializer expression. */
    const init = child(declarator, 'init')
    return init === undefined ? UNKNOWN_SHAPE : this.#exprShape(init, mod, NO_SCOPE)
  }

  /**
   * Shape of one field per resource operation: what a read or write resolves to, or for a stream
   * the data its fold keeps.
   */
  #resourceShape(file: string, operations: unknown, streams: unknown): ITypeShape {
    /** Stream settings by operation. */
    const streamOps = (streams ?? {}) as Record<string, IResourceStreamConfig>
    /** Operation shapes by name. */
    const fields: Record<string, ITypeShape> = {}
    for (const [op, fn] of Object.entries((operations ?? {}) as Record<string, unknown>)) {
      if (Object.hasOwn(streamOps, op)) fields[op] = this.#streamShape(file, streamOps[op])
      else fields[op] = typeof fn === 'string' ? this.#returnShape(file, fn) : UNKNOWN_SHAPE
    }
    return { kind: 'object', fields }
  }

  /**
   * Data shape of a stream: the payload for `replace`, a list of events for `append`, the fold's
   * return otherwise. The payload is `string` for text streams and the named type when declared.
   */
  #streamShape(file: string, stream: IResourceStreamConfig): ITypeShape {
    /** Module of the resource. */
    const mod = this.#module(file)
    /** Shape of one event's data. */
    const payload: ITypeShape =
      stream.parse === 'text'
        ? { kind: 'string' }
        : typeof stream.payload === 'string' && mod !== undefined
          ? this.#aliasShape(stream.payload, mod)
          : UNKNOWN_SHAPE
    if (stream.fold === StreamFold.replace) return payload
    if (stream.fold === StreamFold.append)
      return {
        kind: 'array',
        item: {
          kind: 'object',
          name: STREAM_EVENT_TYPE,
          fields: { type: { kind: 'string' }, id: { kind: 'string' }, data: payload }
        }
      }
    return this.#returnShape(file, stream.fold)
  }

  /** Function node behind the exported name `name` (a function declaration or a `const` arrow). */
  #functionOf(mod: IModuleTypes, name: string): INode | undefined {
    /** Declaration of the name. */
    const value = mod.values.get(name)
    if (value?.type === 'FunctionDeclaration') return value
    /** Initializer of a `const` declaration. */
    const init = child(value, 'init')
    return init?.type === 'ArrowFunctionExpression' || init?.type === 'FunctionExpression'
      ? init
      : undefined
  }

  /**
   * Shape returned by the function exported as `name` in `file`: its declared return type, else the
   * shape of what it returns, read with its typed parameters in scope.
   */
  #returnShape(file: string, name: string): ITypeShape {
    /** Module of the unit. */
    const mod = this.#module(file)
    /** Function node. */
    const fn = mod === undefined ? undefined : this.#functionOf(mod, name)
    if (mod === undefined || fn === undefined) return UNKNOWN_SHAPE
    /** Declared return type, behind its `TSTypeAnnotation` wrapper. */
    const returnType = child(child(fn, 'returnType'), 'typeAnnotation')
    if (returnType !== undefined) return this.#typeShape(returnType, mod)
    /** Typed parameters in scope of the body. */
    const scope = new Map<string, ITypeShape>()
    for (const param of children(fn, 'params')) {
      /** Parameter annotation. */
      const type = annotation(param)
      if (param.type === 'Identifier' && type !== undefined)
        scope.set(String(param.name), this.#typeShape(type, mod))
    }
    /** Function body. */
    const body = child(fn, 'body')
    if (body === undefined) return UNKNOWN_SHAPE
    if (body.type !== 'BlockStatement') return this.#exprShape(body, mod, scope)
    /** First top-level `return` of the body. */
    const returned = children(body, 'body').find((s) => s.type === 'ReturnStatement')
    /** Returned expression. */
    const argument = child(returned, 'argument')
    return argument === undefined ? UNKNOWN_SHAPE : this.#exprShape(argument, mod, scope)
  }

  /** Shape of the alias `name` visible in `mod` (declared there or imported by a relative path). */
  #aliasShape(name: string, mod: IModuleTypes): ITypeShape {
    /** Recursion guard key; covers recursive aliases and circular imports alike. */
    const key = `${mod.file}#${name}`
    if (this.#resolving.has(key)) return UNKNOWN_SHAPE
    this.#resolving.add(key)
    /** Shape of the alias. */
    const shape = this.#declaredAliasShape(name, mod)
    this.#resolving.delete(key)
    return shape
  }

  /** Shape of the alias `name` declared in `mod`, or followed through its relative import. */
  #declaredAliasShape(name: string, mod: IModuleTypes): ITypeShape {
    /** Declaration in this module. */
    const local = mod.aliases.get(name)
    if (local === undefined) {
      /** Imported module declaring the alias. */
      const imported = mod.imports.get(name)
      /** Parsed imported module. */
      const target = imported === undefined ? undefined : this.#module(imported)
      return target === undefined ? UNKNOWN_SHAPE : this.#aliasShape(name, target)
    }
    /** Shape of the declaration body. */
    const shape =
      local.type === 'TSInterfaceDeclaration'
        ? this.#membersShape(children(child(local, 'body'), 'body'), mod)
        : this.#typeShape(child(local, 'typeAnnotation') as INode, mod)
    return shape.kind === 'object' ? { ...shape, name } : shape
  }

  /** Object shape of type members (property signatures). */
  #membersShape(members: readonly INode[], mod: IModuleTypes): ITypeShape {
    /** Field shapes by name. */
    const fields: Record<string, ITypeShape> = {}
    for (const member of members) {
      /** Field name. */
      const name = keyName(child(member, 'key'))
      /** Field type. */
      const type = annotation(member)
      if (member.type === 'TSPropertySignature' && name !== undefined)
        fields[name] = type === undefined ? UNKNOWN_SHAPE : this.#typeShape(type, mod)
    }
    return { kind: 'object', fields }
  }

  /** Shape of a union type: a literal union keeps its text; any other union is `unknown`. */
  #unionShape(node: INode): ITypeShape {
    /** Literal texts of the members. */
    const texts: string[] = []
    for (const member of children(node, 'types')) {
      /** Text of this member when it is a literal type. */
      const text = member.type === 'TSLiteralType' ? literalTypeText(member) : undefined
      if (text === undefined) return UNKNOWN_SHAPE
      texts.push(text)
    }
    return { kind: 'union', text: texts.join(' | ') }
  }

  /** Shape of a type reference: a list, a transparent wrapper or an alias. */
  #referenceShape(node: INode, mod: IModuleTypes): ITypeShape {
    /** Referenced type name. */
    const name = keyName(child(node, 'typeName'))
    /** Type arguments. */
    const args = children(child(node, 'typeArguments'), 'params')
    if (name === undefined) return UNKNOWN_SHAPE
    if (LIST_TYPES.has(name) && args.length === 1)
      return { kind: 'array', item: this.#typeShape(args[0] as INode, mod) }
    if (TRANSPARENT_WRAPPERS.has(name) && args.length === 1)
      return this.#typeShape(args[0] as INode, mod)
    return this.#aliasShape(name, mod)
  }

  /** Shape of a TypeScript type node. */
  #typeShape(node: INode, mod: IModuleTypes): ITypeShape {
    switch (node.type) {
      case 'TSStringKeyword':
        return { kind: 'string' }
      case 'TSNumberKeyword':
        return { kind: 'number' }
      case 'TSBooleanKeyword':
        return { kind: 'boolean' }
      case 'TSLiteralType':
        return { kind: 'union', text: literalTypeText(node) ?? '' }
      case 'TSUnionType':
        return this.#unionShape(node)
      case 'TSArrayType':
        return { kind: 'array', item: this.#typeShape(child(node, 'elementType') as INode, mod) }
      case 'TSTypeOperator':
      case 'TSParenthesizedType':
        return this.#typeShape(child(node, 'typeAnnotation') as INode, mod)
      case 'TSTypeLiteral':
        return this.#membersShape(children(node, 'members'), mod)
      case 'TSTypeReference':
        return this.#referenceShape(node, mod)
      default:
        return UNKNOWN_SHAPE
    }
  }

  /** Shape of an object literal, one field per named property. */
  #objectShape(node: INode, mod: IModuleTypes, scope: IScope): ITypeShape {
    /** Field shapes by name. */
    const fields: Record<string, ITypeShape> = {}
    for (const property of children(node, 'properties')) {
      /** Property name. */
      const name = keyName(child(property, 'key'))
      /** Property value. */
      const value = child(property, 'value')
      if (property.type === 'Property' && name !== undefined && value !== undefined)
        fields[name] = this.#exprShape(value, mod, scope)
    }
    return { kind: 'object', fields }
  }

  /** Shape of a property read: `x.length` is a number, else the field of the object's shape. */
  #memberShape(node: INode, mod: IModuleTypes, scope: IScope): ITypeShape {
    /** Read property name. */
    const name = node.computed === true ? undefined : keyName(child(node, 'property'))
    if (name === 'length') return { kind: 'number' }
    /** Shape of the object read from. */
    const object = this.#exprShape(child(node, 'object') as INode, mod, scope)
    return name !== undefined && object.kind === 'object'
      ? (object.fields[name] ?? UNKNOWN_SHAPE)
      : UNKNOWN_SHAPE
  }

  /** Shape of an expression, by the literal rules of the scanner. */
  #exprShape(node: INode, mod: IModuleTypes, scope: IScope): ITypeShape {
    switch (node.type) {
      case 'Literal':
        return literalShape(node)
      case 'TemplateLiteral':
        return { kind: 'string' }
      case 'TSAsExpression':
      case 'TSSatisfiesExpression':
        return this.#typeShape(child(node, 'typeAnnotation') as INode, mod)
      case 'ParenthesizedExpression':
        return this.#exprShape(child(node, 'expression') as INode, mod, scope)
      case 'ObjectExpression':
        return this.#objectShape(node, mod, scope)
      case 'ArrayExpression': {
        /** First element, which stands for the item shape. */
        const first = children(node, 'elements')[0]
        return {
          kind: 'array',
          item: first === undefined ? UNKNOWN_SHAPE : this.#exprShape(first, mod, scope)
        }
      }
      case 'UnaryExpression':
        return node.operator === '!' ? { kind: 'boolean' } : UNKNOWN_SHAPE
      case 'BinaryExpression':
        return COMPARISON_OPERATORS.has(String(node.operator)) ? { kind: 'boolean' } : UNKNOWN_SHAPE
      case 'MemberExpression':
        return this.#memberShape(node, mod, scope)
      case 'Identifier':
        return scope.get(String(node.name)) ?? UNKNOWN_SHAPE
      default:
        return UNKNOWN_SHAPE
    }
  }
}

/** Unit kinds that carry a data shape. */
const TYPED_KINDS = new Set(['store', 'derive', 'resource', 'model'])

/**
 * Shapes already read per scanned project. A rescan makes a new project object, so the cache never
 * serves shapes of an older scan; `/__part/state` answers after every edit read it for free.
 */
const unitTypesByProject = new WeakMap<object, Record<string, ITypeShape>>()

/**
 * Type shapes of every store, derive, resource and model unit of `project`, keyed `<kind>:<id>`.
 * Parses each unit file and each imported type file once per scanned project.
 */
export function projectUnitTypes(
  project: Pick<IProject, 'units' | 'aliases'>
): Record<string, ITypeShape> {
  /** Shapes read for this scan before. */
  const cached = unitTypesByProject.get(project)
  if (cached !== undefined) return cached
  /** Reader shared by all units, so shared type files parse once. */
  const reader = new UnitTypeReader(project.aliases)
  /** Shapes by unit key. */
  const out: Record<string, ITypeShape> = {}
  for (const [key, unit] of project.units) {
    if (!TYPED_KINDS.has(unit.kind)) continue
    /** Shape of the unit. */
    const shape = reader.readUnit(unit)
    if (shape !== undefined) out[key] = shape
  }
  unitTypesByProject.set(project, out)
  return out
}

/**
 * Units of `project` in the shape the source tree reads: a messages unit carries its extracted
 * `locales` table, the same as in the `/__part/state` payload.
 */
export function bindingSourceUnits(project: Pick<IProject, 'units'>): IBindingSourceUnit[] {
  /** Units in scan order. */
  const out: IBindingSourceUnit[] = []
  for (const unit of project.units.values()) {
    /** Extracted catalogs of a messages unit. */
    const locales = extractUnitMessageCatalogs(unit)
    out.push({
      kind: unit.kind,
      id: unit.id,
      config: locales === undefined ? unit.config : { ...unit.config, locales }
    })
  }
  return out
}
