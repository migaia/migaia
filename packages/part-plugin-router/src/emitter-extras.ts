/**
 * Router Extras codegen helpers (`plugins/router/emitter-extras.ts`): Emits route `loader`,
 * `action`, `guard`, `leaveGuard`, `scroll`, `prefetch`, `$route` bindings (`query.*`, `data`,
 * `pathname`, params), and extended `navigate` steps (`query`, `replace`, `scroll`).
 */
import { dirname, join } from 'node:path'
import { emitStepValue } from '@migaia/part-plugin-react'
import {
  ident,
  RUNTIME_CORE,
  spec,
  type Imports,
  type IPageEmitCtx
} from '@migaia/part-plugin-react'
import { unitKey, type IProject } from '@migaia/part-host'
import type { IPageRouteMeta, IRouteScrollMode } from './types.ts'

/** Absolute path to the router shared context module (`useRoute*`, `navigateRoute`). */
export const ROUTER_CONTEXT_FILE = '@migaia/part-plugin-router/runtime'
export const ROUTER_EXTRAS_FILE = '@migaia/part-plugin-router/runtime'

/**
 * Declarative navigation event step (`{ navigate: '<to>' | { to, query?, replace?, scroll? },
 * query?, replace?, scroll? }`).
 */
export type INavigateStep = {
  /** Destination path literal, `{ $event }` ref, or `{ to, query?, replace?, scroll? }` object. */
  readonly navigate: unknown
  /** Optional query parameters serialized onto the destination URL. */
  readonly query?: Readonly<Record<string, unknown>>
  /** Optional history replacement flag forwarded to `navigateRoute`. */
  readonly replace?: boolean
  /** Optional scroll behavior override (`'top' | 'preserve' | 'none'`). */
  readonly scroll?: IRouteScrollMode
  /** Optional browser schedule modifier before executing navigation. */
  readonly schedule?: unknown
}

/** True when `value` is a structured navigate payload object (`{ to, query?, replace?, scroll? }`). */
function isNavigateObject(value: unknown): value is {
  readonly to: unknown
  readonly query?: Readonly<Record<string, unknown>>
  readonly replace?: boolean
  readonly scroll?: IRouteScrollMode
} {
  return (
    typeof value === 'object' &&
    value !== null &&
    'to' in value &&
    !('$event' in value) &&
    !('$item' in value)
  )
}

/** Emits a single `navigateRoute(...)` statement supporting `to`, `query`, `replace`, and `scroll`. */
export function emitNavigateStepStatement(ctx: IPageEmitCtx, step: INavigateStep): string {
  ctx.imports.add(spec(ctx.file, ROUTER_CONTEXT_FILE), 'navigateRoute')
  /** Structured destination payload when `step.navigate` is `{ to, query?, replace?, scroll? }`. */
  const navObj = isNavigateObject(step.navigate) ? step.navigate : undefined
  /** Raw target expression (string literal or dynamic step value). */
  const rawTarget = navObj !== undefined ? navObj.to : step.navigate
  /** Emitted target pathname expression. */
  const targetExpr =
    typeof rawTarget === 'string'
      ? JSON.stringify(rawTarget)
      : `String(${emitStepValue(rawTarget)} ?? '')`
  /** Effective query map merged from step-level or object-level fields. */
  const querySpec = navObj?.query ?? step.query
  /** Effective replace flag from step-level or object-level fields. */
  const replaceFlag = navObj?.replace ?? step.replace
  /** Effective scroll override from step-level or object-level fields. */
  const scrollMode = navObj?.scroll ?? step.scroll

  if (querySpec === undefined && scrollMode === undefined) {
    return replaceFlag === true
      ? `navigateRoute(${targetExpr}, true)`
      : `navigateRoute(${targetExpr})`
  }
  /** Emitted `INavigateOptions` object literal entries. */
  const optParts: string[] = []
  if (replaceFlag !== undefined) optParts.push(`replace: ${replaceFlag ? 'true' : 'false'}`)
  if (querySpec !== undefined) optParts.push(`query: ${emitStepValue(querySpec)}`)
  if (scrollMode !== undefined) optParts.push(`scroll: ${JSON.stringify(scrollMode)}`)
  return `navigateRoute(${targetExpr}, { ${optParts.join(', ')} })`
}

/**
 * Emits the React hook call expression for a `$route` binding (`true`, `'query.k'`, `'data'`,
 * param).
 */
export function emitRouteBindingExpr(ctx: IPageEmitCtx, selector: string | true): string {
  /** Relative specifier from the generated page file to `plugins/router/context.tsx`. */
  const routerSpec = spec(ctx.file, ROUTER_CONTEXT_FILE)
  if (selector === true) {
    ctx.imports.add(routerSpec, 'useRouteState')
    return 'useRouteState()'
  }
  if (selector === 'pathname') {
    ctx.imports.add(routerSpec, 'useRouterPathname')
    return 'useRouterPathname()'
  }
  if (selector === 'query') {
    ctx.imports.add(routerSpec, 'useRouteQuery')
    return 'useRouteQuery()'
  }
  if (selector.startsWith('query.')) {
    ctx.imports.add(routerSpec, 'useRouteQueryParam')
    return `useRouteQueryParam(${JSON.stringify(selector.slice(6))})`
  }
  if (selector === 'data') {
    ctx.imports.add(routerSpec, 'useRouteData')
    return 'useRouteData()'
  }
  if (selector.startsWith('data.')) {
    ctx.imports.add(routerSpec, 'useRouteValue')
    return `useRouteValue(${JSON.stringify(selector)})`
  }
  if (selector === 'params') {
    ctx.imports.add(routerSpec, 'useRouteParams')
    return 'useRouteParams()'
  }
  if (selector.startsWith('params.')) {
    ctx.imports.add(routerSpec, 'useRouteParam')
    return `useRouteParam(${JSON.stringify(selector.slice(7))})`
  }
  ctx.imports.add(routerSpec, 'useRouteParam')
  return `useRouteParam(${JSON.stringify(selector)})`
}

/** Emits a route `loader` field calling the declared `<resourceId>.<op>` resource read. */
function emitRouteLoaderField(
  project: IProject,
  imports: Imports,
  appFile: string,
  wiringSpec: string,
  loaderSpec: string
): string | undefined {
  /** Dot delimiter separating `<resourceId>.<op>`. */
  const dotIdx = loaderSpec.indexOf('.')
  if (dotIdx <= 0 || dotIdx >= loaderSpec.length - 1) return undefined
  /** Target resource unit id. */
  const resourceId = loaderSpec.slice(0, dotIdx)
  /** Target resource read operation name. */
  const opName = loaderSpec.slice(dotIdx + 1)
  /** Scanned resource unit metadata, if present in the project. */
  const unit = project.units.get(unitKey('resource', resourceId))
  /** Identifier-safe resource id suffix. */
  const rid = ident(resourceId)
  /** Identifier-safe operation suffix. */
  const opId = ident(opName)

  if (unit !== undefined && unit.config.kind === 'resource') {
    /** True when the resource uses the built-in `ResourceRead` engine exported as `read_<rid>_<op>`. */
    const isBuiltInRead =
      unit.config.emit === undefined && (unit.config.reads ?? []).includes(opName)
    if (isBuiltInRead) {
      /** Exported `ResourceRead` variable name inside `wiring.ts`. */
      const readVar = `read_${rid}_${opId}`
      imports.add(wiringSpec, readVar)
      return `loader: async () => { await ${readVar}.refetch(); const snap = ${readVar}.get(); if (snap.status === 'error' && snap.error) throw snap.error; return snap.data }`
    }
    /** Exported operation function name inside the resource unit source module. */
    const opFnName = unit.config.operations[opName]
    if (opFnName !== undefined) {
      /** Local aliased import for the resource operation function. */
      const opAlias = `loaderOp_${rid}_${opId}`
      /** Relative import specifier to `framework/core/index.ts`. */
      const coreSpec = spec(appFile, RUNTIME_CORE)
      imports.add(spec(appFile, unit.file), `${opFnName} as ${opAlias}`)
      imports.add(coreSpec, 'callReadOp')
      imports.add(coreSpec, 'createOpContext')
      return `loader: (ctx) => callReadOp(${opAlias}, createOpContext(ctx.signal))`
    }
  }

  /** Fallback binding referencing `read_<rid>_<op>` exported by `wiring.ts`. */
  const fallbackRead = `read_${rid}_${opId}`
  imports.add(wiringSpec, fallbackRead)
  return `loader: async () => { await ${fallbackRead}.refetch(); const snap = ${fallbackRead}.get(); if (snap.status === 'error' && snap.error) throw snap.error; return snap.data }`
}

/**
 * Emits optional AS24–AS27 extra fields (`loader`, `action`, `guard`, `leaveGuard`, `scroll`,
 * `prefetch`) onto `fields`.
 */
export function appendRouteExtraFields(
  project: IProject,
  imports: Imports,
  appFile: string,
  meta: IPageRouteMeta,
  fields: string[]
): void {
  /** Relative import specifier from `appFile` to sibling `./wiring.ts`. */
  const wiringSpec = spec(appFile, join(dirname(appFile), 'wiring.ts'))

  if (typeof meta.loader === 'string' && meta.loader.trim().length > 0) {
    /** Emitted loader property string for this route record. */
    const loaderField = emitRouteLoaderField(
      project,
      imports,
      appFile,
      wiringSpec,
      meta.loader.trim()
    )
    if (loaderField !== undefined) fields.push(loaderField)
  }

  if (typeof meta.action === 'string' && meta.action.trim().length > 0) {
    /** Exported effect runner identifier in `wiring.ts`. */
    const runSym = `run_${ident(meta.action.trim())}`
    imports.add(wiringSpec, runSym)
    fields.push(`action: (payload) => ${runSym}(payload)`)
  }

  if (typeof meta.guard === 'string' && meta.guard.trim().length > 0) {
    /** Exported guard effect runner identifier in `wiring.ts`. */
    const guardSym = `run_${ident(meta.guard.trim())}`
    imports.add(wiringSpec, guardSym)
    fields.push(`guard: (ctx) => ${guardSym}(ctx) as boolean | string | Promise<boolean | string>`)
  }

  if (typeof meta.leaveGuard === 'string' && meta.leaveGuard.trim().length > 0) {
    /** Trimmed leave-guard reference (`<store>.<field>` or effect id). */
    const ref = meta.leaveGuard.trim()
    /** Optional dot separating store id and boolean field path. */
    const dotIdx = ref.indexOf('.')
    if (dotIdx > 0 && dotIdx < ref.length - 1) {
      /** Store variable symbol exported from `wiring.ts`. */
      const storeSym = `store_${ident(ref.slice(0, dotIdx))}`
      /** Dot-separated field path inside the store state. */
      const fieldPath = ref.slice(dotIdx + 1)
      imports.add(wiringSpec, storeSym)
      imports.add(spec(appFile, ROUTER_EXTRAS_FILE), 'readStoreFieldValue')
      fields.push(
        `leaveGuard: () => Boolean(readStoreFieldValue(${storeSym}, ${JSON.stringify(fieldPath)}))`
      )
    } else {
      /** Exported leave-guard effect runner identifier in `wiring.ts`. */
      const leaveSym = `run_${ident(ref)}`
      imports.add(wiringSpec, leaveSym)
      fields.push(`leaveGuard: (ctx) => ${leaveSym}(ctx) as boolean | string | undefined`)
    }
  }

  if (meta.scroll !== undefined) fields.push(`scroll: ${JSON.stringify(meta.scroll)}`)
  if (meta.prefetch !== undefined) fields.push(`prefetch: ${JSON.stringify(meta.prefetch)}`)
}
