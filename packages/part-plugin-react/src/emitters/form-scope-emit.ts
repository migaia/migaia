/**
 * Form scope emission helpers (`framework/react/emitters/form-scope-emit.ts`). Resolve the nearest
 * ancestor `node.form` of the node being emitted, pick its engine's scope adapters (built-in or
 * `IFormEmitter.scope`), and emit each per-node handle variable once.
 */
import {
  createHostError,
  HostErrorCode,
  hostErrorText,
  type IFormScopeRuntime,
  type IPageNode
} from '@migaia/part-host'
import {
  ident,
  RUNTIME_FORM_SCOPE,
  spec,
  type INodeEmitState,
  type IPageEmitCtx
} from '../layer-emitter.ts'

/** Runtime module owning `FormScopeContext` and the built-in engine adapters. */
export const FORM_SCOPE_RUNTIME = RUNTIME_FORM_SCOPE

/** Scope adapters of the built-in `FormRuntime` engine (used when `node.form.engine` is omitted). */
const BUILTIN_SCOPE: IFormScopeRuntime = {
  modulePath: FORM_SCOPE_RUNTIME,
  fieldHandle: 'useBuiltinFieldHandle',
  stateHandle: 'useBuiltinFormState',
  submit: 'submitBuiltinForm',
  reset: 'resetBuiltinForm',
  validate: 'validateBuiltinFields',
  setField: 'setBuiltinField'
}

/** Key under which the per-node `useFormScope()` variable is recorded in `state.nodeContextVars`. */
const SCOPE_VAR_KEY = '$formScope'

/** Returns the nearest ancestor form node of the node being emitted, or throws `FORM_SCOPE_MISSING`. */
export function nearestFormNode(ctx: IPageEmitCtx, nodeName: string): IPageNode {
  /** Innermost form node on the emission stack. */
  const owner = ctx.formStack[ctx.formStack.length - 1]
  if (owner === undefined) {
    throw createHostError(
      HostErrorCode.FORM_SCOPE_MISSING,
      hostErrorText.formScopeMissing(
        nodeName,
        'form metadata used outside any node declaring `form`'
      )
    )
  }
  return owner
}

/** Resolves the scope adapters of `formNode`'s engine, or throws `FORM_SCOPE_MISSING`. */
export function scopeRuntimeOf(ctx: IPageEmitCtx, formNode: IPageNode): IFormScopeRuntime {
  /** Engine name chosen by the owning form node. */
  const engine = formNode.form?.engine
  if (engine === undefined) return BUILTIN_SCOPE
  /** Scope adapters declared by the engine's `IFormEmitter`. */
  const scope = ctx.project.pluginRegistry.formEmitters.get(engine)?.scope
  if (scope === undefined) {
    throw createHostError(
      HostErrorCode.FORM_SCOPE_MISSING,
      hostErrorText.formScopeMissing(
        formNode.id,
        `form engine "${engine}" declares no scope adapters`
      )
    )
  }
  return scope
}

/** Emits `const formScope = useFormScope()` once per node and returns the variable name. */
function ensureScopeVar(ctx: IPageEmitCtx, state: INodeEmitState): string {
  /** Previously emitted scope variable for this node. */
  const existing = state.nodeContextVars.get(SCOPE_VAR_KEY)
  if (existing !== undefined) return existing
  ctx.imports.add(spec(ctx.file, FORM_SCOPE_RUNTIME), 'useFormScope')
  state.lines.push('  const formScope = useFormScope()')
  state.nodeContextVars.set(SCOPE_VAR_KEY, 'formScope')
  return 'formScope'
}

/** Emits the engine's field handle hook for `name` once per node and returns its variable name. */
export function ensureFieldVar(ctx: IPageEmitCtx, state: INodeEmitState, name: string): string {
  /** Per-node cache key for this field. */
  const key = `$field:${name}`
  /** Previously emitted handle variable. */
  const existing = state.nodeContextVars.get(key)
  if (existing !== undefined) return existing
  /** Scope adapters of the owning form's engine. */
  const runtime = scopeRuntimeOf(ctx, nearestFormNode(ctx, state.name))
  const scopeVar = ensureScopeVar(ctx, state)
  ctx.imports.add(spec(ctx.file, runtime.modulePath), runtime.fieldHandle)
  /** Handle variable for this field. */
  const varName = `fld_${ident(name)}`
  state.lines.push(
    `  const ${varName} = ${runtime.fieldHandle}(${scopeVar}, ${JSON.stringify(name)})`
  )
  state.nodeContextVars.set(key, varName)
  return varName
}

/** Emits the engine's form-state hook once per node and returns its variable name. */
export function ensureFormStateVar(ctx: IPageEmitCtx, state: INodeEmitState): string {
  /** Per-node cache key for the form-state handle. */
  const key = '$formState'
  /** Previously emitted state variable. */
  const existing = state.nodeContextVars.get(key)
  if (existing !== undefined) return existing
  /** Scope adapters of the owning form's engine. */
  const runtime = scopeRuntimeOf(ctx, nearestFormNode(ctx, state.name))
  const scopeVar = ensureScopeVar(ctx, state)
  ctx.imports.add(spec(ctx.file, runtime.modulePath), runtime.stateHandle)
  state.lines.push(`  const formState = ${runtime.stateHandle}(${scopeVar})`)
  state.nodeContextVars.set(key, 'formState')
  return 'formState'
}

/** Emits the awaited submit call of the owning form's engine (used by `{ submitForm: true }`). */
export function emitSubmitExpr(ctx: IPageEmitCtx, state: INodeEmitState): string {
  /** Scope adapters of the owning form's engine. */
  const runtime = scopeRuntimeOf(ctx, nearestFormNode(ctx, state.name))
  const scopeVar = ensureScopeVar(ctx, state)
  ctx.imports.add(spec(ctx.file, runtime.modulePath), runtime.submit)
  return `await ${runtime.submit}(${scopeVar})`
}

/**
 * Emits the awaited field-subset validation of the owning form's engine (used by `{ validateForm:
 * [...] }`); the call yields `{ ok }` / `{ ok: false, errorCount }`.
 */
export function emitValidateExpr(
  ctx: IPageEmitCtx,
  state: INodeEmitState,
  fields: readonly string[]
): string {
  /** Scope adapters of the owning form's engine. */
  const runtime = scopeRuntimeOf(ctx, nearestFormNode(ctx, state.name))
  /** Per-node form scope variable. */
  const scopeVar = ensureScopeVar(ctx, state)
  ctx.imports.add(spec(ctx.file, runtime.modulePath), runtime.validate)
  return `await ${runtime.validate}(${scopeVar}, ${JSON.stringify(fields)})`
}

/**
 * Emits the programmatic field write of the owning form's engine (used by `{ setField }`);
 * `valueExpr` is the already emitted step value.
 */
export function emitSetFieldExpr(
  ctx: IPageEmitCtx,
  state: INodeEmitState,
  field: string,
  valueExpr: string,
  onlyIfPristine: boolean
): string {
  /** Scope adapters of the owning form's engine. */
  const runtime = scopeRuntimeOf(ctx, nearestFormNode(ctx, state.name))
  /** Per-node form scope variable. */
  const scopeVar = ensureScopeVar(ctx, state)
  ctx.imports.add(spec(ctx.file, runtime.modulePath), runtime.setField)
  return `${runtime.setField}(${scopeVar}, ${JSON.stringify(field)}, ${valueExpr}, ${onlyIfPristine})`
}
