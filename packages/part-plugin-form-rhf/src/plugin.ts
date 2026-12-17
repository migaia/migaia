/**
 * `form-rhf` codegen plugin (`plugins/form-rhf/plugin.ts`): Registers `formEmitters: { rhf:
 * rhfFormEmitter }` emitting native `react-hook-form@7.92.0` controllers (`useRhfFormController` /
 * `useRhfField` backed by `useForm` + `standardSchemaResolver`).
 */
import type { IModelConfig, IModelFieldSpec } from '@migaia/part-host'
import type { IFormEmitCtx, IFormEmitter, IPartPlugin } from '@migaia/part-host'
import { ident, spec } from '@migaia/part-host/emit'

/** Absolute path to the `form-rhf` runtime module. */
const RUNTIME_PATH = '@migaia/part-plugin-form-rhf/runtime'

/** Model config extended with schema and dependency metadata. */
type IModelWithSchema = IModelConfig & {
  readonly schema?: string
  readonly dependencies?: Readonly<Record<string, readonly string[]>>
}

/** Returns the default literal value for a model field spec when `spec.default` is omitted. */
function defaultValueForField(fieldSpec: IModelFieldSpec): unknown {
  if (fieldSpec.default !== undefined) return fieldSpec.default
  if (fieldSpec.type === 'boolean') return false
  if (fieldSpec.type === 'number') return 0
  if (fieldSpec.type === 'array') return []
  if (fieldSpec.type === 'object') return {}
  return ''
}

/** Builds a plain JSON-serializable defaultValues object from `modelConfig.fields`. */
function buildModelDefaults(modelConfig: IModelConfig): Readonly<Record<string, unknown>> {
  /** Initial values record derived from model field specs. */
  const defaults: Record<string, unknown> = {}
  for (const [name, fieldSpec] of Object.entries(modelConfig.fields)) {
    defaults[name] = defaultValueForField(fieldSpec)
  }
  return defaults
}

/** Merges model-level and page-node-level dependent field re-validation maps in O(n). */
function mergeDependencies(
  modelDeps: Readonly<Record<string, readonly string[]>> | undefined,
  nodeDeps: Readonly<Record<string, readonly string[]>> | undefined
): Readonly<Record<string, readonly string[]>> | undefined {
  if (modelDeps === undefined && nodeDeps === undefined) return undefined
  /** Merged dependency map keyed by trigger field name. */
  const merged: Record<string, readonly string[]> = {}
  if (modelDeps !== undefined) {
    for (const [field, targets] of Object.entries(modelDeps)) merged[field] = [...targets]
  }
  if (nodeDeps !== undefined) {
    for (const [field, targets] of Object.entries(nodeDeps)) {
      const existing = merged[field]
      merged[field] =
        existing === undefined ? [...targets] : [...new Set([...existing, ...targets])]
    }
  }
  return Object.keys(merged).length > 0 ? merged : undefined
}

/** Emits a native `useRhfFormController(...)` setup into a page node declaring `node.form`. */
function emitRhfForm(ctx: IFormEmitCtx): void {
  /** Extended model config carrying optional Standard Schema export and dependencies. */
  const model = ctx.modelConfig as IModelWithSchema
  /** Relative import specifier pointing to `plugins/form-rhf/runtime.ts`. */
  const runtimeSpec = spec(ctx.file, RUNTIME_PATH)
  /** Relative import specifier pointing to the user's `models/<id>.ts` module. */
  const modelSpec = spec(ctx.file, ctx.modelUnit.file)
  ctx.imports.add(runtimeSpec, 'useRhfFormController')

  /** Option property snippets passed to `useRhfFormController({ ... })`. */
  const entries: string[] = []
  if (model.schema !== undefined) {
    /** Imported schema identifier alias scoped to this model. */
    const schemaAlias = `schema_${ctx.mid}`
    ctx.imports.add(modelSpec, `${model.schema} as ${schemaAlias}`)
    entries.push(`schema: ${schemaAlias}`)
  }

  /** Serialized default values derived from the model declaration. */
  const defaults = buildModelDefaults(ctx.modelConfig)
  entries.push(`defaultValues: ${JSON.stringify(defaults)}`)

  if (ctx.form.discriminator !== undefined) {
    entries.push(`discriminator: ${JSON.stringify(ctx.form.discriminator)}`)
  }
  if (ctx.form.branches !== undefined) {
    entries.push(`branchFields: ${JSON.stringify(ctx.form.branches)}`)
  }

  /** Combined dependent-field re-validation map. */
  const deps = mergeDependencies(model.dependencies, ctx.form.dependencies)
  if (deps !== undefined) {
    entries.push(`dependencies: ${JSON.stringify(deps)}`)
  }

  /** Required field names for ARIA `aria-required` helpers. */
  const requiredFields: string[] = []
  /** Emitted formatter map entries (`field: alias`). */
  const formatterEntries: string[] = []
  /** Emitted parser map entries (`field: alias`). */
  const parserEntries: string[] = []
  for (const [fieldName, fieldSpec] of Object.entries(ctx.modelConfig.fields)) {
    if (fieldSpec.required === true) requiredFields.push(fieldName)
    if (fieldSpec.format !== undefined) {
      const alias = `fmt_${ctx.mid}_${ident(fieldName)}`
      ctx.imports.add(modelSpec, `${fieldSpec.format} as ${alias}`)
      formatterEntries.push(`${JSON.stringify(fieldName)}: ${alias}`)
    }
    if (fieldSpec.parse !== undefined) {
      const alias = `parse_${ctx.mid}_${ident(fieldName)}`
      ctx.imports.add(modelSpec, `${fieldSpec.parse} as ${alias}`)
      parserEntries.push(`${JSON.stringify(fieldName)}: ${alias}`)
    }
  }
  if (requiredFields.length > 0) entries.push(`requiredFields: ${JSON.stringify(requiredFields)}`)
  if (formatterEntries.length > 0) entries.push(`formatters: { ${formatterEntries.join(', ')} }`)
  if (parserEntries.length > 0) entries.push(`parsers: { ${parserEntries.join(', ')} }`)
  if (ctx.form.leavePrompt !== undefined)
    entries.push(`leavePrompt: ${JSON.stringify(ctx.form.leavePrompt)}`)
  entries.push('shouldUnregister: true')
  entries.push(`formId: ${JSON.stringify(ctx.node.id)}`)

  ctx.lines.push(
    `  const ${ctx.formVar} = useRhfFormController<Record<string, unknown>>({ ${entries.join(', ')} })`
  )
}

/** Pluggable form engine emitter targeting native `react-hook-form` (`engine: 'rhf'`). */
export const rhfFormEmitter: IFormEmitter = {
  name: 'rhf',
  emitForm: emitRhfForm,
  scope: {
    modulePath: '@migaia/part-plugin-form-rhf/runtime',
    fieldHandle: 'useRhfFieldHandle',
    stateHandle: 'useRhfFormStateHandle',
    submit: 'submitRhfForm',
    reset: 'resetRhfForm',
    validate: 'validateRhfFields',
    setField: 'setRhfField'
  }
}

/** Default-exported plugin descriptor loaded via `plugins/form-rhf/plugin.json`. */
const formRhfPlugin: IPartPlugin = {
  name: 'form-rhf',
  formEmitters: {
    rhf: rhfFormEmitter
  }
}

export default formRhfPlugin
