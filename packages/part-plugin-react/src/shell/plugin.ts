/**
 * Shell plugin entry (`plugins/shell/plugin.ts`):
 *
 * - Contributes `ShellErrorOutletProvider` (order 10) and `ShellDialogHostProvider` (order 20) as
 *   root `<App />` wrappers configurable via `part.config.ts` `pluginOptions.shell`.
 * - Contributes `boundaryLayerEmitter` (`name: 'boundary'`) wrapping any node declaring a `boundary`
 *   layer (`{ fallback?, fallbackText?, fallbackTitle?, resetLabel?, resetOn? }`) in
 *   `ShellErrorBoundary`.
 */
import type { IAppRootWrapper, IPartPlugin } from '@migaia/part-host'
import { bindingExpr } from '../emitters/bindings.ts'
import {
  spec as moduleSpec,
  type ILayerEmitter,
  type INodeEmitState,
  type IPageEmitCtx
} from '../layer-emitter.ts'
import {
  isBinding,
  isI18nRef,
  parseStoreRead,
  unitKey,
  type IDocumentText,
  type IPageNode,
  type IProject
} from '@migaia/part-host'
import type { IShellDialogStyle } from './dialog-host-provider.tsx'
import type { IShellErrorVariant } from './error-outlet-provider.tsx'

/** Configurable shell UI options accepted under `part.config.ts` `pluginOptions.shell`. */
export type IShellPluginOptions = {
  readonly errorTitle?: string
  readonly errorVariant?: IShellErrorVariant
  readonly errorEmptyText?: string
  readonly errorTestId?: string
  readonly dialogStyle?: IShellDialogStyle
  readonly dialogPart?: string
  readonly dialogClassName?: string
  readonly dialogTestId?: string
}

/** Bare package specifier for the shell plugin runtime components. */
const SHELL_MODULE = '@migaia/part-plugin-react/shell'
/** Module specifier for the root error outlet provider component. */
const ERROR_OUTLET_PROVIDER = SHELL_MODULE
/** Module specifier for the root dialog host provider component. */
const DIALOG_HOST_PROVIDER = SHELL_MODULE
/** Module specifier for the node error boundary component. */
const ERROR_BOUNDARY_FILE = SHELL_MODULE

/** Per-node map storing emitted `resetKeys` expression lists between `emit` and `wrapElement`. */
const nodeResetKeys = new WeakMap<INodeEmitState, readonly string[]>()

/** Serializes optional string props into a JSX attribute string (`key={"val"} ...`). */
function buildStaticPropsExpr(
  entries: ReadonlyArray<readonly [string, unknown]>
): string | undefined {
  /** Rendered `prop={json}` fragments for defined values. */
  const parts: string[] = []
  for (const [key, value] of entries) {
    if (value !== undefined) parts.push(`${key}={${JSON.stringify(value)}}`)
  }
  return parts.length > 0 ? parts.join(' ') : undefined
}

/** Reads optional `pluginOptions.shell` from `project.config`. */
function readShellOptions(project: IProject): IShellPluginOptions {
  /** Raw plugin option bag configured for `'shell'`, if any. */
  const raw = project.config.pluginOptions?.shell
  return (raw ?? {}) as IShellPluginOptions
}

/** Builds root providers (`ShellErrorOutletProvider` -> `ShellDialogHostProvider`). */
function getShellRootWrappers(project: IProject): readonly IAppRootWrapper[] {
  /** Shell plugin UI options configured in `part.config.ts`. */
  const opts = readShellOptions(project)
  /** JSX prop string forwarded to `ShellErrorOutletProvider`. */
  const errorProps = buildStaticPropsExpr([
    ['errorTitle', opts.errorTitle],
    ['errorVariant', opts.errorVariant],
    ['errorEmptyText', opts.errorEmptyText],
    ['errorTestId', opts.errorTestId]
  ])
  /** JSX prop string forwarded to `ShellDialogHostProvider`. */
  const dialogProps = buildStaticPropsExpr([
    ['dialogStyle', opts.dialogStyle],
    ['dialogPart', opts.dialogPart],
    ['dialogClassName', opts.dialogClassName],
    ['dialogTestId', opts.dialogTestId]
  ])
  return [
    {
      modulePath: ERROR_OUTLET_PROVIDER,
      component: 'ShellErrorOutletProvider',
      order: 10,
      ...(errorProps === undefined ? {} : { propsExpr: errorProps })
    },
    {
      modulePath: DIALOG_HOST_PROVIDER,
      component: 'ShellDialogHostProvider',
      order: 20,
      ...(dialogProps === undefined ? {} : { propsExpr: dialogProps })
    }
  ]
}

/** Emits a JSX prop expression for a literal or `{ $t }` localized boundary text value. */
function emitBoundaryTextExpr(value: IDocumentText): string {
  if (isI18nRef(value)) {
    const args = value.args !== undefined ? `, ${JSON.stringify(value.args)}` : ''
    return `t(${JSON.stringify(value.$t)}${args})`
  }
  return JSON.stringify(value)
}

/** Plugin-owned `ILayerEmitter` for the node `boundary` layer (`ShellErrorBoundary`). */
export const boundaryLayerEmitter: ILayerEmitter = {
  name: 'boundary',
  emit(ctx: IPageEmitCtx, state: INodeEmitState, node: IPageNode): void {
    const boundary = node.boundary
    if (boundary === undefined) return
    if (
      isI18nRef(boundary.fallbackTitle) ||
      isI18nRef(boundary.fallbackText) ||
      isI18nRef(boundary.resetLabel)
    ) {
      state.needT = true
    }
    if (boundary.resetOn === undefined || boundary.resetOn.length === 0) return
    /** Emitted JS expressions placed inside `resetKeys={[...]}`. */
    const keyExprs: string[] = []
    for (let i = 0; i < boundary.resetOn.length; i += 1) {
      const entry = boundary.resetOn[i]
      if (isBinding(entry)) {
        const varName = `boundaryReset_${i}`
        state.lines.push(`  const ${varName} = ${bindingExpr(ctx, state, entry)}`)
        keyExprs.push(varName)
      } else if (typeof entry === 'string' && entry.includes('.')) {
        const { store, field } = parseStoreRead(entry)
        if (field !== undefined && ctx.project.units.has(unitKey('store', store))) {
          const varName = `boundaryReset_${i}`
          state.lines.push(
            `  const ${varName} = ${bindingExpr(ctx, state, { store, select: field })}`
          )
          keyExprs.push(varName)
        } else {
          keyExprs.push(JSON.stringify(entry))
        }
      } else {
        keyExprs.push(JSON.stringify(entry))
      }
    }
    nodeResetKeys.set(state, keyExprs)
  },
  wrapElement(
    ctx: IPageEmitCtx,
    state: INodeEmitState,
    node: IPageNode,
    _part,
    element: string
  ): string {
    const boundary = node.boundary
    if (boundary === undefined) return element
    ctx.imports.add(moduleSpec(ctx.file, ERROR_BOUNDARY_FILE), 'ShellErrorBoundary')
    /** Assembled JSX props passed to `ShellErrorBoundary`. */
    const props: string[] = [`boundaryId={${JSON.stringify(node.id)}}`]
    if (boundary.fallback !== undefined)
      props.push(`fallback={${JSON.stringify(boundary.fallback)}}`)
    if (boundary.fallbackTitle !== undefined)
      props.push(`fallbackTitle={${emitBoundaryTextExpr(boundary.fallbackTitle)}}`)
    if (boundary.fallbackText !== undefined)
      props.push(`fallbackText={${emitBoundaryTextExpr(boundary.fallbackText)}}`)
    if (boundary.resetLabel !== undefined)
      props.push(`resetLabel={${emitBoundaryTextExpr(boundary.resetLabel)}}`)
    /** Emitted `resetKeys` expressions computed during `emit`, if any. */
    const resetKeys = nodeResetKeys.get(state)
    if (resetKeys !== undefined && resetKeys.length > 0) {
      props.push(`resetKeys={[${resetKeys.join(', ')}]}`)
    }
    return `<ShellErrorBoundary ${props.join(' ')}>${element}</ShellErrorBoundary>`
  }
}

/** Shell plugin definition loaded dynamically by `scanProject`. */
const shellPlugin: IPartPlugin = {
  name: 'shell',
  getAppRootWrappers: getShellRootWrappers,
  layerEmitters: [boundaryLayerEmitter]
}

export default shellPlugin
