// @vitest-environment jsdom
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { act, memo, useRef, useSyncExternalStore } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import * as v from 'valibot'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  buildGraph,
  checkProject,
  generate,
  registerPlugin,
  scanProject,
  type IFormEmitter,
  type IMutablePluginRegistry,
  type IPartPlugin
} from '@migaia/part-host'
import { reactTarget } from '@migaia/part-plugin-react'
import formMiniPlugin from '@migaia/part-plugin-form-mini'
import {
  useMiniForm,
  useMiniFormField,
  type IMiniForm
} from '@migaia/part-plugin-form-mini/runtime'
import { FormRuntime, type IModelConfig, type IStandardSchemaV1 } from '@migaia/part-runtime'
import formRhfPlugin from '../src/plugin.ts'
import { useRhfField, useRhfFormController, type IRhfFormController } from '../src/runtime.ts'

/** Enables React 19 `act(...)` flushing inside jsdom. */
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** Active DOM mount point cleaned up after each test. */
let container: HTMLDivElement
/** Active React root unmounted after each test. */
let root: Root
/** Temporary project directories cleaned up after each test. */
const tempDirs: string[] = []

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => {
    root.unmount()
  })
  container.remove()
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

/** Model fields shared across builtin, RHF, and form-mini parity checks. */
const PRODUCT_MODEL: IModelConfig = {
  kind: 'model',
  fields: {
    name: { type: 'string', required: true },
    price: { type: 'number', required: true }
  }
}

/** Zod Standard Schema v1 validator for the product form. */
const ZOD_PRODUCT_SCHEMA = z.object({
  name: z.string().min(2, 'name must be at least 2 chars'),
  price: z.number().min(1, 'price must be positive')
})

/** Valibot Standard Schema v1 validator with identical rules and messages. */
const VALIBOT_PRODUCT_SCHEMA = v.object({
  name: v.pipe(v.string(), v.minLength(2, 'name must be at least 2 chars')),
  price: v.pipe(v.number(), v.minValue(1, 'price must be positive'))
})

/** Parity outcome recorded for one `(engine, schema)` combination. */
type IParityOutcome = {
  readonly initialDirty: boolean
  readonly afterEditDirty: boolean
  readonly invalidErrors: Readonly<Record<string, string | undefined>>
  readonly submittedValues: Readonly<Record<string, unknown>> | undefined
}

/** Formats cents to dollar string (`format`/`parse` round-trip). */
function formatPrice(val: unknown): string {
  return typeof val === 'number' && Number.isFinite(val) ? `$${val}` : ''
}

/** Parses optional `$` prefix into numeric price. */
function parsePrice(raw: string): number {
  const num = Number(raw.replace(/^\$/, '').trim())
  return Number.isNaN(num) ? 0 : num
}

/** Runs the same form scenario on built-in `FormRuntime` with any Standard Schema v1. */
async function runBuiltinParity(schema: IStandardSchemaV1): Promise<IParityOutcome> {
  /** Built-in FormRuntime instance. */
  const form = new FormRuntime<{ name: string; price: number }>('product', PRODUCT_MODEL, {
    initialValues: { name: '', price: 0 },
    schema,
    fieldFormatters: { price: formatPrice },
    fieldParsers: { price: parsePrice }
  })
  /** Dirty flag before any edits. */
  const initialDirty = form.dirty
  // Invalid submit
  form.setValue('name', 'A')
  form.setInputValue('price', '$0')
  /** Dirty flag after editing fields. */
  const afterEditDirty = form.dirty
  expect(form.getFormattedValue('price')).toBe('$0')
  expect(await form.submit()).toBe(false)
  /** Validation errors produced by the Standard Schema. */
  const invalidErrors = {
    name: form.getFieldSnapshot('name').error,
    price: form.getFieldSnapshot('price').error
  }
  // Valid submit
  form.setValue('name', 'Keyboard')
  form.setInputValue('price', '$99')
  /** Payload captured by submit callback. */
  let submittedValues: Readonly<Record<string, unknown>> | undefined
  expect(
    await form.submit((vals) => {
      submittedValues = { ...vals }
    })
  ).toBe(true)
  return { initialDirty, afterEditDirty, invalidErrors, submittedValues }
}

/** Mutable ref holder populated by `RhfParityHarness` for test inspection. */
type IRhfParityBox = {
  ctrl?: IRhfFormController<{ name: string; price: number }>
  nameField?: ReturnType<typeof useRhfField<{ name: string; price: number }, 'name'>>
  priceField?: ReturnType<typeof useRhfField<{ name: string; price: number }, 'price'>>
}

/** Module-level RHF parity host component avoiding local function declarations. */
function RhfParityHarness(props: {
  readonly schema: IStandardSchemaV1
  readonly box: IRhfParityBox
}) {
  /** Native RHF controller backed by `props.schema`. */
  const ctrl = useRhfFormController<{ name: string; price: number }>({
    defaultValues: { name: '', price: 0 },
    schema: props.schema,
    formatters: { price: formatPrice },
    parsers: { price: parsePrice }
  })
  /** Isolated RHF field handles. */
  const nameField = useRhfField(ctrl.control, 'name')
  const priceField = useRhfField(ctrl.control, 'price')
  props.box.ctrl = ctrl
  props.box.nameField = nameField
  props.box.priceField = priceField
  return (
    <form>
      <input name="name" value={nameField.displayValue} onChange={() => {}} />
      <input name="price" value={priceField.displayValue} onChange={() => {}} />
    </form>
  )
}

/** Monotonic mount key ensuring each parity run starts with a clean React component instance. */
let parityMountSeq = 0

/** Runs the same form scenario on `react-hook-form` (`useRhfFormController` + `useRhfField`). */
async function runRhfParity(schema: IStandardSchemaV1): Promise<IParityOutcome> {
  /** Shared handle box populated by `RhfParityHarness`. */
  const box: IRhfParityBox = {}
  parityMountSeq += 1

  await act(async () => {
    root.render(<RhfParityHarness key={`rhf-${parityMountSeq}`} schema={schema} box={box} />)
  })
  /** Initial dirty flag. */
  const initialDirty = box.ctrl!.dirty

  await act(async () => {
    box.nameField!.onChange('A')
    box.priceField!.onInputChange('$0')
  })
  expect(box.priceField!.displayValue).toBe('$0')
  /** Dirty flag after editing. */
  const afterEditDirty = box.ctrl!.dirty

  await act(async () => {
    const failed = await box.ctrl!.submit()
    expect(failed.ok).toBe(false)
  })
  /** Validation errors reported by the Standard Schema resolver. */
  const invalidErrors = {
    name: box.nameField!.error,
    price: box.priceField!.error
  }

  await act(async () => {
    box.nameField!.onChange('Keyboard')
    box.priceField!.onInputChange('$99')
  })
  /** Submitted values captured on valid submit. */
  let submittedValues: Readonly<Record<string, unknown>> | undefined
  await act(async () => {
    const res = await box.ctrl!.submit()
    expect(res.ok).toBe(true)
    if (res.ok) submittedValues = { ...res.values }
  })
  return { initialDirty, afterEditDirty, invalidErrors, submittedValues }
}

/** Mutable ref holder populated by `MiniParityHarness` for test inspection. */
type IMiniParityBox = {
  form?: IMiniForm<{ name: string; price: number }>
  nameField?: ReturnType<typeof useMiniFormField<{ name: string; price: number }, 'name'>>
  priceField?: ReturnType<typeof useMiniFormField<{ name: string; price: number }, 'price'>>
}

/** Module-level `form-mini` parity host component avoiding local function declarations. */
function MiniParityHarness(props: {
  readonly schema: IStandardSchemaV1
  readonly box: IMiniParityBox
}) {
  /** Active `form-mini` controller backed by `props.schema`. */
  const form = useMiniForm<{ name: string; price: number }>({
    defaultValues: { name: '', price: 0 },
    schema: props.schema as never,
    formatters: { price: formatPrice },
    parsers: { price: parsePrice }
  })
  /** Isolated mini form field handles. */
  const nameField = useMiniFormField(form, 'name')
  const priceField = useMiniFormField(form, 'price')
  props.box.form = form
  props.box.nameField = nameField
  props.box.priceField = priceField
  return <form />
}

/** Runs the same form scenario on `form-mini` (`useMiniForm` + `useMiniFormField`). */
async function runMiniParity(schema: IStandardSchemaV1): Promise<IParityOutcome> {
  /** Shared handle box populated by `MiniParityHarness`. */
  const box: IMiniParityBox = {}
  parityMountSeq += 1

  await act(async () => {
    root.render(<MiniParityHarness key={`mini-${parityMountSeq}`} schema={schema} box={box} />)
  })
  /** Initial dirty flag. */
  const initialDirty = box.form!.getFormSnapshot().dirty

  await act(async () => {
    box.nameField!.onChange('A')
    box.priceField!.onInputChange('$0')
  })
  expect(box.priceField!.displayValue).toBe('$0')
  /** Dirty flag after edits. */
  const afterEditDirty = box.form!.getFormSnapshot().dirty

  await act(async () => {
    const failed = await box.form!.submit()
    expect(failed.ok).toBe(false)
  })
  /** Validation errors produced by `form-mini`. */
  const invalidErrors = {
    name: box.nameField!.error,
    price: box.priceField!.error
  }

  await act(async () => {
    box.nameField!.onChange('Keyboard')
    box.priceField!.onInputChange('$99')
  })
  /** Submitted payload on valid submit. */
  let submittedValues: Readonly<Record<string, unknown>> | undefined
  await act(async () => {
    const res = await box.form!.submit()
    expect(res.ok).toBe(true)
    if (res.ok) submittedValues = { ...res.values }
  })
  return { initialDirty, afterEditDirty, invalidErrors, submittedValues }
}

/** Builds a 200-field default values map (`f0` .. `f199`). */
function buildLargeDefaults(): Record<string, string> {
  /** 200 initial empty string fields. */
  const out: Record<string, string> = {}
  for (let i = 0; i < 200; i += 1) out[`f${i}`] = `v${i}`
  return out
}

/** Memoized RHF leaf field counting its own renders. */
const RhfLeafField = memo(function RhfLeafField(props: {
  readonly control: IRhfFormController<Record<string, string>>['control']
  readonly name: string
  readonly renders: Map<string, number>
  readonly setters: Map<string, (val: string) => void>
}) {
  props.renders.set(props.name, (props.renders.get(props.name) ?? 0) + 1)
  /** Isolated RHF controller hook for this single field. */
  const field = useRhfField(props.control, props.name)
  props.setters.set(props.name, field.onChange)
  return <span data-field={props.name}>{field.displayValue}</span>
})

/** Memoized built-in FormRuntime leaf field counting its own renders. */
const BuiltinLeafField = memo(function BuiltinLeafField(props: {
  readonly form: FormRuntime<Record<string, string>>
  readonly name: string
  readonly renders: Map<string, number>
}) {
  props.renders.set(props.name, (props.renders.get(props.name) ?? 0) + 1)
  /** Isolated per-field snapshot subscription. */
  const snap = useSyncExternalStore(
    (listener) => props.form.subscribeField(props.name, listener),
    () => props.form.getFieldSnapshot(props.name)
  )
  return <span data-field={props.name}>{snap.formattedValue}</span>
})

/** Module-level 200-field RHF isolation host component. */
function LargeRhfFormHost(props: {
  readonly fieldNames: readonly string[]
  readonly renders: Map<string, number>
  readonly setters: Map<string, (val: string) => void>
}) {
  /** Stable initial defaults ref for the 200-field RHF controller. */
  const defaultsRef = useRef<Record<string, string> | null>(null)
  if (defaultsRef.current === null) defaultsRef.current = buildLargeDefaults()
  /** Non-subscribing RHF controller. */
  const ctrl = useRhfFormController<Record<string, string>>({
    defaultValues: defaultsRef.current
  })
  return (
    <div>
      {props.fieldNames.map((name) => (
        <RhfLeafField
          key={name}
          control={ctrl.control}
          name={name}
          renders={props.renders}
          setters={props.setters}
        />
      ))}
    </div>
  )
}

/** Module-level 200-field built-in `FormRuntime` isolation host component. */
function LargeBuiltinFormHost(props: {
  readonly fieldNames: readonly string[]
  readonly form: FormRuntime<Record<string, string>>
  readonly renders: Map<string, number>
}) {
  return (
    <div>
      {props.fieldNames.map((name) => (
        <BuiltinLeafField key={name} form={props.form} name={name} renders={props.renders} />
      ))}
    </div>
  )
}

/** Custom 4th test form emitter proving pluggability without touching part-host. */
const customFormEmitter: IFormEmitter = {
  name: 'custom-test-form',
  emitForm(ctx): void {
    ctx.imports.add('./custom-form-lib.ts', 'useCustomTestForm')
    ctx.lines.push(`  const ${ctx.formVar} = useCustomTestForm(${JSON.stringify(ctx.node.id)})`)
  }
}

/** Test plugin bundling `customFormEmitter`. */
const customFormPlugin: IPartPlugin = {
  name: 'test-form-custom',
  formEmitters: { 'custom-test-form': customFormEmitter }
}

/** Creates a temp metadata project testing form engine codegen and contract checks. */
function createFormProject(options: {
  readonly engine?: string
  readonly badSchema?: boolean
}): string {
  /** Temporary project root. */
  const rootDir = mkdtempSync(join(tmpdir(), 'tianshu-form-engines-'))
  tempDirs.push(rootDir)
  mkdirSync(join(rootDir, 'models'), { recursive: true })
  mkdirSync(join(rootDir, 'parts', 'box'), { recursive: true })
  mkdirSync(join(rootDir, 'pages'), { recursive: true })

  writeFileSync(join(rootDir, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'frm' }))
  writeFileSync(
    join(rootDir, 'parts', 'box', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: {}, events: [], container: true })\nexport function Box() { return null }\n`
  )
  writeFileSync(
    join(rootDir, 'models', 'item.ts'),
    options.badSchema
      ? `import { defineModel } from '@migaia/part-host'\nexport default defineModel({ schema: 'badSchema', fields: { name: { type: 'string', required: true } } })\nexport const badSchema = { notStandard: true }\n`
      : `import { defineModel } from '@migaia/part-host'\nexport default defineModel({ fields: { name: { type: 'string', required: true } } })\n`
  )
  writeFileSync(
    join(rootDir, 'pages', 'home.json'),
    JSON.stringify({
      id: 'home',
      route: '/',
      root: {
        id: 'form-root',
        part: 'box',
        form:
          options.engine === undefined
            ? { model: 'item' }
            : { model: 'item', engine: options.engine }
      }
    })
  )
  return rootDir
}

describe('Pluggable form engines (builtin, react-hook-form, form-mini) and Standard Schema (Zod, Valibot)', () => {
  it('produces identical binding, dirty state, validation errors, and submit payload across builtin, RHF, and form-mini with both Zod and Valibot', async () => {
    /** Expected shared parity outcome for all 6 `(engine x schema)` combinations. */
    const expected: IParityOutcome = {
      initialDirty: false,
      afterEditDirty: true,
      invalidErrors: {
        name: 'name must be at least 2 chars',
        price: 'price must be positive'
      },
      submittedValues: { name: 'Keyboard', price: 99 }
    }

    expect(await runBuiltinParity(ZOD_PRODUCT_SCHEMA)).toEqual(expected)
    expect(await runBuiltinParity(VALIBOT_PRODUCT_SCHEMA)).toEqual(expected)
    expect(await runRhfParity(ZOD_PRODUCT_SCHEMA)).toEqual(expected)
    expect(await runRhfParity(VALIBOT_PRODUCT_SCHEMA)).toEqual(expected)
    expect(await runMiniParity(ZOD_PRODUCT_SCHEMA)).toEqual(expected)
    expect(await runMiniParity(VALIBOT_PRODUCT_SCHEMA)).toEqual(expected)
  })

  it('generates native form calls for builtin, rhf, form-mini, and a custom test plugin, and rejects unknown engines or non-Standard schemas in checkProject', async () => {
    /** Check codegen for rhf, form-mini, and custom-test-form plugins. */
    for (const [engine, expectedCall] of [
      ['rhf', 'useRhfFormController'],
      ['form-mini', 'useMiniForm'],
      ['custom-test-form', 'useCustomTestForm']
    ] as const) {
      const rootDir = createFormProject({ engine })
      const project = await scanProject(rootDir)
      const registry = project.pluginRegistry as IMutablePluginRegistry
      registerPlugin(registry, formRhfPlugin)
      registerPlugin(registry, formMiniPlugin)
      registerPlugin(registry, customFormPlugin)
      expect(checkProject(project).filter((f) => f.level === 'error')).toEqual([])
      const outDir = join(rootDir, '.generated')
      generate(project, buildGraph(project), { outDir, dev: true }, reactTarget)
      const page = readFileSync(join(outDir, 'pages', 'home.tsx'), 'utf8')
      expect(page).toContain(expectedCall)
    }

    /** Unknown engine name and non-Standard Schema object without adapter both fail checkProject. */
    const badRoot = createFormProject({ engine: 'does-not-exist', badSchema: true })
    const badProject = await scanProject(badRoot)
    const errors = checkProject(badProject).filter((f) => f.level === 'error')
    expect(errors.some((f) => f.message.includes('UNKNOWN_PLUGIN_EXTENSION'))).toBe(true)
    expect(errors.some((f) => f.message.includes('INVALID_MODEL_SCHEMA'))).toBe(true)
  })

  it('re-renders only the single edited field in a 200-field form under both RHF and built-in FormRuntime', async () => {
    /** Field names `f0` .. `f199`. */
    const fieldNames = Array.from({ length: 200 }, (_, i) => `f${i}`)

    // 1. react-hook-form 200-field isolation
    /** Per-field render counter map for RHF. */
    const rhfRenders = new Map<string, number>()
    /** Per-field setter map for RHF. */
    const rhfSetters = new Map<string, (val: string) => void>()

    await act(async () => {
      root.render(
        <LargeRhfFormHost fieldNames={fieldNames} renders={rhfRenders} setters={rhfSetters} />
      )
    })
    /** Snapshot of render counts before editing `f42`. */
    const beforeRhf = new Map(rhfRenders)
    await act(async () => {
      rhfSetters.get('f42')?.('updated-42')
    })
    /** Fields whose render count increased after editing `f42`. */
    const changedRhf = fieldNames.filter((n) => (rhfRenders.get(n) ?? 0) > (beforeRhf.get(n) ?? 0))
    expect(changedRhf).toEqual(['f42'])
    expect(container.querySelector('[data-field="f42"]')?.textContent).toBe('updated-42')

    // 2. Built-in FormRuntime 200-field isolation
    /** Built-in model config with 200 string fields. */
    const largeFields: Record<string, { readonly type: 'string' }> = {}
    for (const name of fieldNames) largeFields[name] = { type: 'string' }
    /** Built-in FormRuntime instance for 200 fields. */
    const builtinForm = new FormRuntime<Record<string, string>>(
      'large',
      { kind: 'model', fields: largeFields },
      { initialValues: buildLargeDefaults() }
    )
    /** Per-field render counter map for built-in FormRuntime. */
    const builtinRenders = new Map<string, number>()

    await act(async () => {
      root.render(
        <LargeBuiltinFormHost fieldNames={fieldNames} form={builtinForm} renders={builtinRenders} />
      )
    })
    /** Snapshot of render counts before editing `f137`. */
    const beforeBuiltin = new Map(builtinRenders)
    await act(async () => {
      builtinForm.setValue('f137', 'updated-137')
    })
    /** Fields whose render count increased after editing `f137`. */
    const changedBuiltin = fieldNames.filter(
      (n) => (builtinRenders.get(n) ?? 0) > (beforeBuiltin.get(n) ?? 0)
    )
    expect(changedBuiltin).toEqual(['f137'])
    expect(container.querySelector('[data-field="f137"]')?.textContent).toBe('updated-137')
  })
})
