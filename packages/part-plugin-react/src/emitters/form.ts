/**
 * Form layer emitter (`framework/react/emitters/form.ts`): A node declaring `node.form` owns one
 * form controller — a pluggable `IFormEmitter` when `node.form.engine` is set, else the built-in
 * `useFormModel` — and publishes it to descendants through `FormScopeContext` as a stable ref.
 * Descendant `field` nodes, `{ $field }` / `{ $form }` bindings and `{ submitForm: true }` steps
 * resolve against the nearest such node. The form node's element receives `id = <node.id>` so a
 * failed submit can focus inside it.
 */
import { createHostError, HostErrorCode } from '@migaia/part-host'
import type { IBinding, IPageNode } from '@migaia/part-host'
import { hostErrorText } from '@migaia/part-host'
import {
  ident,
  requireUnit,
  RUNTIME_REACT,
  spec,
  type ILayerEmitter,
  type INodeEmitState,
  type IPageEmitCtx
} from '../layer-emitter.ts'
import { bindingExpr } from './bindings.ts'
import { projectHasI18n } from './events-values.ts'
import { FORM_SCOPE_RUNTIME, scopeRuntimeOf } from './form-scope-emit.ts'

/** Emits the built-in `useFormModel` controller and returns the expression published to the scope. */
function emitBuiltinController(
  ctx: IPageEmitCtx,
  state: INodeEmitState,
  node: IPageNode,
  mid: string,
  modelId: string
): string {
  /** Built-in controller variable inside the node component. */
  const formVar = `form_${state.name}`
  /** Relative import specifier of generated `wiring.ts`. */
  const wiringSpec = spec(ctx.file, ctx.wiringFile)
  ctx.imports.add(spec(ctx.file, RUNTIME_REACT), 'useFormModel')
  ctx.imports.add(wiringSpec, `model_${mid}`)
  ctx.imports.add(wiringSpec, `modelOptions_${mid}`)
  /** Option entries: model wiring, form id for ARIA ids, and node-level overrides. */
  const extras: string[] = [
    `...modelOptions_${mid}`,
    `formId: ${JSON.stringify(node.id)}`,
    'registerOnMount: true'
  ]
  // With message catalogs the app's i18n runtime puts the rule messages in the page language.
  if (projectHasI18n(ctx.project)) {
    ctx.imports.add(wiringSpec, 'i18n')
    extras.push('i18n')
  }
  if (node.form?.dependencies !== undefined)
    extras.push(`dependencies: ${JSON.stringify(node.form.dependencies)}`)
  if (node.form?.leavePrompt !== undefined)
    extras.push(`leavePrompt: ${JSON.stringify(node.form.leavePrompt)}`)
  state.lines.push(
    `  const ${formVar} = useFormModel(${JSON.stringify(modelId)}, model_${mid}, { ${extras.join(', ')} })`
  )
  /** Scope object fields published to `FormScopeContext`. */
  const scopeFields = [`runtime: ${formVar}.runtime`, `formId: ${JSON.stringify(node.id)}`]
  if (node.form?.discriminator !== undefined && node.form?.branches !== undefined) {
    scopeFields.push(
      `discriminator: ${JSON.stringify(node.form.discriminator)}`,
      `branches: ${JSON.stringify(node.form.branches)}`
    )
  }
  return `{ ${scopeFields.join(', ')} }`
}

/** Emits `useFormValues(...)` so the form resets to `values` whenever that binding changes. */
function emitFormValues(
  ctx: IPageEmitCtx,
  state: INodeEmitState,
  node: IPageNode,
  values: IBinding
): void {
  /** Reset adapter of the form's engine. */
  const reset = scopeRuntimeOf(ctx, node).reset
  ctx.imports.add(spec(ctx.file, scopeRuntimeOf(ctx, node).modulePath), reset)
  ctx.imports.add(spec(ctx.file, FORM_SCOPE_RUNTIME), 'useFormValues')
  state.lines.push(`  const formValues_${state.name} = ${bindingExpr(ctx, state, values)}`)
  state.lines.push(
    `  useFormValues(formScopeRef_${state.name}, formValues_${state.name}, ${reset})`
  )
}

/**
 * Layer emitter owning `node.form`: controller emission, scope ref, form root id and scope
 * Provider.
 */
export const formLayerEmitter: ILayerEmitter = {
  name: 'form',
  beforeRender(ctx: IPageEmitCtx, state: INodeEmitState, node: IPageNode): void {
    const formSpec = node.form
    if (formSpec === undefined) return
    /** Resolved `models/<id>.ts` unit referenced by `node.form.model`. */
    const modelUnit = requireUnit(ctx.project, 'model', formSpec.model)
    if (modelUnit.config.kind !== 'model') return
    /** Identifier-safe model suffix. */
    const mid = ident(modelUnit.id)
    /** Expression published as `FormScopeContext` ref `current`. */
    let controllerExpr: string
    if (formSpec.engine !== undefined) {
      /** Pluggable form engine registered by a plugin (`form-rhf`, `form-mini`, etc.). */
      const emitter = ctx.project.pluginRegistry.formEmitters.get(formSpec.engine)
      if (emitter === undefined) {
        throw createHostError(
          HostErrorCode.UNKNOWN_PLUGIN_EXTENSION,
          hostErrorText.unknownPluginExtension('form engine', formSpec.engine, [
            ...ctx.project.pluginRegistry.formEmitters.keys()
          ])
        )
      }
      controllerExpr = `form_${state.name}`
      emitter.emitForm({
        project: ctx.project,
        page: ctx.page,
        node,
        form: formSpec,
        modelUnit,
        modelConfig: modelUnit.config,
        mid,
        file: ctx.file,
        wiringFile: ctx.wiringFile,
        imports: ctx.imports,
        formVar: controllerExpr,
        lines: state.lines,
        props: state.props
      })
    } else {
      controllerExpr = emitBuiltinController(ctx, state, node, mid, modelUnit.id)
    }
    ctx.imports.add(spec(ctx.file, FORM_SCOPE_RUNTIME), 'useFormScopeRef')
    state.lines.push(`  const formScopeRef_${state.name} = useFormScopeRef(${controllerExpr})`)
    if (formSpec.values !== undefined) emitFormValues(ctx, state, node, formSpec.values)
    state.extraAttrs.set('id', node.id)
  },
  wrapElement(
    ctx: IPageEmitCtx,
    state: INodeEmitState,
    node: IPageNode,
    _part,
    element: string
  ): string {
    if (node.form === undefined) return element
    ctx.imports.add(spec(ctx.file, FORM_SCOPE_RUNTIME), 'FormScopeContext')
    return `<FormScopeContext.Provider value={formScopeRef_${state.name}}>${element}</FormScopeContext.Provider>`
  }
}
