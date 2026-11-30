/**
 * Extended event-chain step emitters (`framework/react/emitters/events-steps.ts`): Emits `download`
 * , `all` parallel step groups, and `transaction` multi-store atomic blocks . Extracted from
 * `events-control.ts` to keep every file well below the 300 code-line ceiling.
 */
import type { IStep } from '@migaia/part-host'
import { ensureStoreVar, ident, storeScopeOf } from '../layer-emitter.ts'
import {
  emitStepValueWithScope,
  emitStoreFieldWrite,
  type IEventsEmitCtx,
  type IStepScopeVars
} from './events-values.ts'

/** Descriptor returned by primary step emitters for `events-control.ts`. */
export type IPrimaryActionResult = {
  readonly expr: string
  readonly awaited: boolean
  readonly producesValue: boolean
}

/** Recursive step-list emitter callback passed in from `events-control.ts`. */
export type IEmitStepListFn = (
  ectx: IEventsEmitCtx,
  steps: readonly IStep[],
  scope: IStepScopeVars
) => string[]

/** Emits a `download` step targeting `downloadFeature.start(...)`. */
export function emitDownloadStep(
  ectx: IEventsEmitCtx,
  step: Extract<IStep, { readonly download: unknown }>,
  scope: IStepScopeVars
): IPrimaryActionResult {
  const { ctx, browserRuntime, wiringSpec } = ectx
  ctx.imports.add(browserRuntime, 'downloadFeature')
  /** Serialized `IDownloadOptions` fields for `downloadFeature.start`. */
  const dl = step.download
  const fields: string[] = [
    `filename: ${typeof dl.filename === 'string' ? JSON.stringify(dl.filename) : `String(${emitStepValueWithScope(dl.filename, scope, ectx)} ?? 'download')`}`
  ]
  if (dl.url !== undefined) {
    fields.push(
      `url: ${typeof dl.url === 'string' ? JSON.stringify(dl.url) : `String(${emitStepValueWithScope(dl.url, scope, ectx)} ?? '')`}`
    )
  }
  if (dl.blob !== undefined)
    fields.push(`blob: (${emitStepValueWithScope(dl.blob, scope, ectx)} as Blob)`)
  if (dl.data !== undefined) fields.push(`data: ${emitStepValueWithScope(dl.data, scope, ectx)}`)
  if (dl.mimeType !== undefined) fields.push(`mimeType: ${JSON.stringify(dl.mimeType)}`)
  if (dl.resource !== undefined) {
    /** Separator offset splitting `<resId>.<opName>`. */
    const dot = dl.resource.indexOf('.')
    const resId = dot > 0 ? dl.resource.slice(0, dot) : dl.resource
    const opName = dot > 0 ? dl.resource.slice(dot + 1) : ''
    const resVar = `resource_${ident(resId)}`
    ctx.imports.add(wiringSpec, resVar)
    const callArg = dl.args !== undefined ? emitStepValueWithScope(dl.args, scope, ectx) : ''
    fields.push(`resource: () => (${resVar} as any)[${JSON.stringify(opName)}](${callArg})`)
  }
  if (dl.onProgressStore !== undefined) {
    /** Store write statement updating download progress percentage on each transport event. */
    const writeStmt = emitStoreFieldWrite(
      ectx,
      dl.onProgressStore.store,
      dl.onProgressStore.select,
      '__dlProgress.percent ?? 100'
    )
    fields.push(`onProgress: (__dlProgress) => { ${writeStmt} }`)
  }
  return {
    expr: `await downloadFeature.start({ ${fields.join(', ')} })`,
    awaited: true,
    producesValue: true
  }
}

/**
 * Emits an `all` parallel step group with a shared `AbortController` so when any branch rejects,
 * sibling branches receive an aborted `AbortSignal` and the error propagates to `catch`.
 */
export function emitAllStep(
  ectx: IEventsEmitCtx,
  step: Extract<IStep, { readonly all: readonly IStep[] }>,
  scope: IStepScopeVars,
  emitStepList: IEmitStepListFn
): IPrimaryActionResult {
  /** Local AbortController variable name for this parallel step group. */
  const ctrlVar = `__allCtrl_${ectx.counter.n++}`
  /** Branch scope passing the shared `AbortSignal` to every branch effect. */
  const branchScope: IStepScopeVars = { ...scope, signalVar: `${ctrlVar}.signal` }
  /** Parallel async IIFE branches passed to `Promise.all`, aborting siblings on rejection. */
  const branches: string[] = []
  for (const sub of step.all) {
    const body = emitStepList(ectx, [sub], branchScope).join('; ')
    branches.push(
      `(async () => { try { ${body} } catch (__branchErr) { ${ctrlVar}.abort(__branchErr); throw __branchErr } })()`
    )
  }
  return {
    expr: `await (async () => { const ${ctrlVar} = new AbortController(); try { return await Promise.all([${branches.join(', ')}]) } finally { ${ctrlVar}.abort() } })()`,
    awaited: true,
    producesValue: true
  }
}

/** Emits a multi-store `transaction` step (`await runTransaction([...], async => {... })`). */
export function emitTransactionStep(
  ectx: IEventsEmitCtx,
  step: Extract<
    IStep,
    {
      readonly transaction: { readonly stores: readonly string[]; readonly steps: readonly IStep[] }
    }
  >,
  scope: IStepScopeVars,
  emitStepList: IEmitStepListFn
): IPrimaryActionResult {
  const { ctx, state, handlerDeps, coreRuntime } = ectx
  ctx.imports.add(coreRuntime, 'runTransaction')
  /** Resolved store variable expressions participating in this transaction. */
  const storeVars: string[] = []
  for (const storeId of step.transaction.stores) {
    const storeVar = ensureStoreVar(ctx, state, storeId)
    if (storeScopeOf(ctx.project, storeId) !== 'app') handlerDeps.add(storeVar)
    storeVars.push(storeVar)
  }
  /** Inner transaction body statements. */
  const body = emitStepList(ectx, step.transaction.steps, scope).join('; ')
  return {
    expr: `await runTransaction([${storeVars.join(', ')}], async () => { ${body} })`,
    awaited: true,
    producesValue: true
  }
}
