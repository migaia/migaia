/**
 * Extended plugin extension contracts (`framework/plugin-contracts.ts`): Defines `IFormEmitter`,
 * `ISchemaAdapterPlugin`, `IBuildEnhancer`, and `IPluginConflict` re-exported by
 * `framework/plugin-registry.ts` to keep every module under 300 code lines.
 */
import type { IModelConfig } from './define.ts'
import type { Imports, IPageEmitCtx } from './emit/kit.ts'
import type { INodeFormSpec, IPageNode, IProject, IUnit } from './scan-types.ts'

/** Root React Provider wrapper contributed by a plugin around `<App />` when used. */
export type IAppRootWrapper = {
  /** Absolute path to the module exporting `component`. */
  readonly modulePath: string
  /** Named React component export accepting `{ children: ReactNode }`. */
  readonly component: string
  /** Optional static JSX prop string appended to the opening tag. */
  readonly propsExpr?: string
  /** Optional deterministic composition order (lower wraps outermost; default `50`). */
  readonly order?: number
  /**
   * When true, wrapper is emitted ONLY in dev builds (`options.dev === true`) and omitted from prod
   * bundles.
   */
  readonly devOnly?: boolean
}

/** Arguments passed to `IFormEmitter.emitWiring` for optional `wiring.ts` codegen. */
export type IFormWiringCtx = {
  readonly project: IProject
  readonly unit: IUnit
  readonly config: IModelConfig
  /** Identifier-safe model suffix (`ident(unit.id)`). */
  readonly mid: string
  /** Absolute path to the generated `wiring.ts` file. */
  readonly file: string
  readonly imports: Imports
  readonly body: string[]
}

/** Arguments passed to `IFormEmitter.emitForm` on a page node declaring `node.form`. */
export type IFormEmitCtx = {
  readonly project: IProject
  readonly page: IPageEmitCtx['page']
  readonly node: IPageNode
  readonly form: INodeFormSpec
  readonly modelUnit: IUnit
  readonly modelConfig: IModelConfig
  /** Identifier-safe model suffix (`ident(modelUnit.id)`). */
  readonly mid: string
  /** Absolute path to the generated page `.tsx` file. */
  readonly file: string
  /** Absolute path to the generated `wiring.ts` file. */
  readonly wiringFile: string
  readonly imports: Imports
  /** Local form controller variable name (`form_<nodeName>`). */
  readonly formVar: string
  /** Statements emitted inside the page node component body. */
  readonly lines: string[]
  /** Extra JSX props passed to the node's part component. */
  readonly props: string[]
}

/**
 * Runtime exports adapting an engine to the engine-neutral form handles
 * (`framework/core/form-handle.ts`). Each export receives the `FormScopeContext` ref published by
 * the owning `node.form`.
 */
export type IFormScopeRuntime = {
  /** Absolute path to the module exporting the adapters. */
  readonly modulePath: string
  /**
   * Hook `(scope, name) => IFormFieldHandle` used by metadata `field` nodes and `{ $field }`
   * bindings.
   */
  readonly fieldHandle: string
  /** Hook `(scope) => IFormStateHandle` used by `{ $form }` bindings. */
  readonly stateHandle: string
  /** Async function `(scope) => Promise<IFormSubmitOutcome>` used by `{ submitForm: true }` steps. */
  readonly submit: string
  /** Function `(scope, values) => void` used when `node.form.values` changes. */
  readonly reset: string
  /**
   * Async function `(scope, names) => Promise<IFormValidateOutcome>` used by `{ validateForm: [...]
   * }` steps: validates only `names`, shows their errors and focuses the first invalid control.
   */
  readonly validate: string
  /**
   * Function `(scope, name, value, onlyIfPristine) => void` used by `{ setField }` steps; with
   * `onlyIfPristine` it leaves a field the user edited untouched.
   */
  readonly setField: string
}

/** Pluggable form engine emitter selected by `node.form.engine`. */
export type IFormEmitter = {
  readonly name: string
  /** Optional: emits model/schema helpers into `wiring.ts`. */
  readonly emitWiring?: (ctx: IFormWiringCtx) => void
  /** Emits the form controller hook setup in a page node (`const <formVar> = ...`). */
  readonly emitForm: (ctx: IFormEmitCtx) => void
  /**
   * Adapters that let metadata `field` nodes, `{ $field }`, `{ $form }` and `submitForm` use this
   * engine.
   */
  readonly scope?: IFormScopeRuntime
  /** Optional root Provider wrappers contributed when this form engine is used. */
  readonly appRootWrappers?: readonly IAppRootWrapper[]
}

/** Optional non-Standard-Schema validation adapter plugin registered via `schemaAdapters`. */
export type ISchemaAdapterPlugin = {
  readonly name: string
  readonly modulePath: string
  readonly exportName: string
}

/** Build-time enhancer hook executed by the codegen target before emitting files. */
export type IBuildEnhancer = {
  readonly name: string
  /** Optional transform invoked before emit; may return a transformed `IProject` or `void`. */
  readonly beforeEmit?: (
    project: IProject,
    options: { readonly outDir: string; readonly dev: boolean }
  ) => IProject | void
}

/**
 * Conflict recorded when two plugins register duplicate emitter names, adapters, or qualified part
 * ids.
 */
export type IPluginConflict = {
  readonly kind: string
  readonly id: string
  readonly existingPlugin: string
  readonly conflictingPlugin: string
}
