/** Grouping of remote definitions by kind under the plugin specification keys. */
import { BuiltinKind } from '../editor-hints.ts'
import type { IDescriptor } from '../types.ts'

/**
 * Remote definitions grouped under the plugin specification keys: code exports (`enhancers`,
 * `derives`, `effects`, `resources`, `hooks`, `reducers`), data kinds (`fragments`, `models`,
 * `httpApis`), extension kinds outside `BuiltinKind` (`extensions`), and built-in kinds a remote
 * cannot supply (`unsupported`).
 */
export type IRemoteDefinitionGroups<T> = {
  readonly enhancers: T[]
  readonly derives: T[]
  readonly effects: T[]
  readonly resources: T[]
  readonly hooks: T[]
  readonly reducers: T[]
  readonly fragments: T[]
  readonly models: T[]
  readonly httpApis: T[]
  readonly extensions: T[]
  readonly unsupported: T[]
}

/** Group key of each groupable kind; nine fixed entries. */
const GROUP_OF: Readonly<
  Record<
    string,
    | 'enhancers'
    | 'derives'
    | 'effects'
    | 'resources'
    | 'hooks'
    | 'reducers'
    | 'fragments'
    | 'models'
    | 'httpApis'
  >
> = {
  enhancer: 'enhancers',
  derive: 'derives',
  effect: 'effects',
  resource: 'resources',
  hook: 'hooks',
  reducer: 'reducers',
  fragment: 'fragments',
  model: 'models',
  'http-api': 'httpApis'
}

/**
 * Groups definitions by `descriptor.kind` in one pass, keeping input order inside each group. Never
 * throws; callers decide how to report `unsupported`.
 */
export function groupRemoteDefinitions<T extends { readonly descriptor: IDescriptor }>(
  definitions: Iterable<T>
): IRemoteDefinitionGroups<T> {
  /** Groups under construction. */
  const groups: IRemoteDefinitionGroups<T> = {
    enhancers: [],
    derives: [],
    effects: [],
    resources: [],
    hooks: [],
    reducers: [],
    fragments: [],
    models: [],
    httpApis: [],
    extensions: [],
    unsupported: []
  }
  for (const definition of definitions) {
    /** Kind of the definition. */
    const kind = definition.descriptor.kind
    if (Object.hasOwn(GROUP_OF, kind))
      groups[GROUP_OF[kind] as keyof IRemoteDefinitionGroups<T>].push(definition)
    else if (Object.hasOwn(BuiltinKind, kind)) groups.unsupported.push(definition)
    else groups.extensions.push(definition)
  }
  return groups
}
