/**
 * React target emitter kit (`@migaia/part-plugin-react`): Re-exports target-neutral contracts from
 * `@migaia/part-host/emit` and defines bare package specifiers emitted into generated TSX modules
 * plus `wrapGeneratedAppRoot` and `ensureStoreVar`.
 */
import type { IAppRootWrapper } from '@migaia/part-host'
import {
  buildPropertyAccess,
  canonicalStoreId,
  contextEmitterOf,
  fileHeader,
  ident,
  Imports,
  isEventRef,
  isExternalSourceStore,
  noteDerivePageStores,
  notePageStore,
  requirePart,
  requireUnit,
  resourceEmitterOf,
  scopedStoresOfEffect,
  SelectorRegistry,
  spec,
  storeEmitterOf,
  storeScopeOf,
  type IGenerateOptions,
  type IGenerateTarget,
  type ILayerEmitter,
  type INodeEmitState,
  type IPageEmitCtx,
  type IRowSubscribeState,
  type IStepEmission
} from '@migaia/part-host/emit'

export {
  buildPropertyAccess,
  canonicalStoreId,
  contextEmitterOf,
  fileHeader,
  ident,
  Imports,
  isEventRef,
  isExternalSourceStore,
  noteDerivePageStores,
  notePageStore,
  requirePart,
  requireUnit,
  resourceEmitterOf,
  scopedStoresOfEffect,
  SelectorRegistry,
  spec,
  storeEmitterOf,
  storeScopeOf,
  type IGenerateOptions,
  type IGenerateTarget,
  type ILayerEmitter,
  type INodeEmitState,
  type IPageEmitCtx,
  type IRowSubscribeState,
  type IStepEmission
}

/** Core runtime package specifier emitted into generated files. */
export const RUNTIME_CORE = '@migaia/part-runtime'
/** Browser runtime package specifier emitted into generated files. */
export const RUNTIME_BROWSER = '@migaia/part-plugin-dom'
/** Shell runtime package specifier emitted into generated files. */
export const RUNTIME_SHELL = '@migaia/part-runtime/shell'
/**
 * `localStorage` key the generated i18n runtime restores and persists the active locale under. The
 * console and the editor store the user's language under the same key, so an app hosted by the
 * platform (staged or production) opens in the language the user chose there; `?lang=` still wins.
 */
export const LOCALE_PERSIST_KEY = 'tianshu:locale'
/** React runtime bindings specifier emitted into generated files. */
export const RUNTIME_REACT = '@migaia/part-plugin-react/runtime'
/** React behavior and gesture hooks specifier emitted into generated files. */
export const RUNTIME_BEHAVIOR_HOOK = '@migaia/part-plugin-react/runtime'
/** Virtualized list component specifier emitted into generated files. */
export const RUNTIME_VIRTUAL_LIST = '@migaia/part-plugin-react/runtime'
/** Form scope runtime specifier emitted into generated files. */
export const RUNTIME_FORM_SCOPE = '@migaia/part-plugin-react/runtime'
/** Fragment depth context specifier emitted into generated files. */
export const RUNTIME_FRAGMENT_DEPTH = '@migaia/part-plugin-react/runtime'
/** Shared host contract types specifier emitted into generated files. */
export const DEFINE_FILE = '@migaia/part-host'

/**
 * Wraps the root JSX returned by `export function App(...)` in generated `app.tsx` with any
 * plugin-contributed root Provider wrappers.
 */
export function wrapGeneratedAppRoot(
  code: string,
  appFile: string,
  rootWrappers: readonly IAppRootWrapper[]
): string {
  if (rootWrappers.length === 0) return code
  /** Deduplicated import lines inserted after the generated header comment. */
  const importLines: string[] = []
  /** Ordered wrapper component names and optional static prop strings. */
  const tags: { readonly name: string; readonly props: string }[] = []
  for (let i = 0; i < rootWrappers.length; i += 1) {
    const w = rootWrappers[i]
    const alias = `PluginRoot_${i}_${ident(w.component)}`
    importLines.push(`import { ${w.component} as ${alias} } from '${spec(appFile, w.modulePath)}'`)
    tags.push({ name: alias, props: w.propsExpr ? ` ${w.propsExpr}` : '' })
  }
  /** Header newline boundary after the generated banner comment. */
  const firstNl = code.indexOf('\n')
  /** Code with plugin root wrapper imports prepended right after the header comment. */
  const withImports =
    firstNl >= 0
      ? `${code.slice(0, firstNl + 1)}${importLines.join('\n')}\n${code.slice(firstNl + 1)}`
      : `${importLines.join('\n')}\n${code}`
  /** Opening tag sequence from outermost to innermost wrapper. */
  const openTags = tags.map((t) => `<${t.name}${t.props}>`).join('')
  /** Closing tag sequence from innermost to outermost wrapper. */
  const closeTags = [...tags]
    .reverse()
    .map((t) => `</${t.name}>`)
    .join('')
  /** Match the `export function App(...) { ... return (<expr>) }` body. */
  const appIdx = withImports.indexOf('export function App(')
  if (appIdx < 0) return withImports
  // The top-level return of `App` sits at two spaces; deeper ones (a listener cleanup) do not.
  /** Line break before the top-level `return ` of `export function App`. */
  const retLine = withImports.indexOf('\n  return ', appIdx)
  if (retLine < 0) return withImports
  /** Top-level `return ` keyword inside `export function App`. */
  const retIdx = retLine + 1
  /** Closing brace of `export function App` at column 0. */
  const endIdx = withImports.indexOf('\n}\n', retIdx)
  if (endIdx < 0) return withImports
  /** Raw returned JSX expression inside `App`. */
  const retExpr = withImports.slice(retIdx + '  return '.length, endIdx).trim()
  /** Parenthesized JSX expression stripped of outer `(...)` if present. */
  const inner =
    retExpr.startsWith('(') && retExpr.endsWith(')') ? retExpr.slice(1, -1).trim() : retExpr
  return `${withImports.slice(0, retIdx)}  return (\n    ${openTags}${inner}${closeTags}\n  )${withImports.slice(endIdx)}`
}

/**
 * Ensures the current node component has an expression referencing `storeId` according to its
 * scope.
 */
export function ensureStoreVar(ctx: IPageEmitCtx, state: INodeEmitState, storeId: string): string {
  /** Canonical store id resolving unqualified library stores. */
  const resolvedId = canonicalStoreId(ctx.project, storeId)
  const existing = state.nodeStoreVars.get(resolvedId)
  if (existing !== undefined) return existing
  const sid = ident(resolvedId)
  const scope = storeScopeOf(ctx.project, resolvedId)
  const wiringSpec = spec(ctx.file, ctx.wiringFile)
  if (scope === 'app') {
    ctx.imports.add(wiringSpec, `store_${sid}`)
    return `store_${sid}`
  }
  if (scope === 'page' || scope === 'section') {
    if (scope === 'page') notePageStore(ctx, resolvedId)
    ctx.imports.add(wiringSpec, `useStore_${sid}`)
    const varName = `store_${sid}`
    state.nodeStoreVars.set(resolvedId, varName)
    state.lines.push(`  const ${varName} = useStore_${sid}()`)
    return varName
  }
  ctx.imports.add(spec(ctx.file, RUNTIME_REACT), 'useStoreInstance')
  ctx.imports.add(wiringSpec, `createStore_${sid}`)
  const varName = `store_${sid}`
  state.nodeStoreVars.set(resolvedId, varName)
  state.lines.push(`  const ${varName} = useStoreInstance(createStore_${sid})`)
  return varName
}
