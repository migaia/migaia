/**
 * Data generators run as edit commands. `columns-from-source` writes a table's columns from the
 * item type of its bound source; `generate-form` adds a form built from a model. Both read types
 * from the scanned project, write the texts they create as messages, then change the page through
 * one tree command, so the editor and agents get the same result and undo it as one step.
 */
import type { IModelFieldSpec } from './define.ts'
import { bindingShape } from './binding-sources.ts'
import type { IEditCommandResult } from './edit-commands.ts'
import { addGeneratedMessages, type IGeneratedMessage } from './edit-messages.ts'
import { requireString } from './edit-tree.ts'
import { createHostError, HostErrorCode } from './error-code.ts'
import type { IBinding, IPage, IPageNode, IProject } from './scan.ts'
import { generatedText, hostErrorText } from './text.ts'
import { arrayItemShape, isScalarShape } from './type-shape.ts'
import { projectUnitTypes } from './unit-types.ts'

/** Edit commands of this module; both need the scanned project (see `editOptionsFor`). */
export const DATA_EDIT_COMMANDS = {
  'columns-from-source': 'columns-from-source',
  'generate-form': 'generate-form'
} as const

/** Name of one data edit command. */
export type IDataEditCommand = keyof typeof DATA_EDIT_COMMANDS

/** Runs one tree edit command (`add-node`, `set-prop`) on the project; given by the edit engine. */
export type ITreeCommandRunner = (
  command: string,
  payload: Readonly<Record<string, unknown>>
) => IEditCommandResult

/** Mutable node built by `generate-form` before it is written. */
type IGeneratedNode = Record<string, unknown> & { id: string; part: string }

/** Control a model field type renders as: the part and its fixed props. */
type IControlSpec = { readonly part: string; readonly props?: Readonly<Record<string, string>> }

/**
 * Control per model field type. `enum` fields get a select built by `enumControl`; `array` and
 * `object` fields have no single control and are skipped; the result lists them.
 */
const CONTROL_BY_TYPE: Readonly<Record<string, IControlSpec>> = {
  string: { part: 'shadcn:input' },
  number: { part: 'shadcn:input', props: { type: 'number' } },
  boolean: { part: 'shadcn:switch' },
  date: { part: 'shadcn:input', props: { type: 'date' } }
}

/** Throws `EDIT_INVALID_COMMAND` for `command` with `detail`. */
function invalidEdit(command: string, detail: string): never {
  throw createHostError(
    HostErrorCode.EDIT_INVALID_COMMAND,
    hostErrorText.editInvalidCommand(command, detail)
  )
}

/** Throws `EDIT_TARGET_NOT_FOUND` for the `kind` target `id`. */
function targetNotFound(kind: string, id: string): never {
  throw createHostError(
    HostErrorCode.EDIT_TARGET_NOT_FOUND,
    hostErrorText.editTargetNotFound(kind, id)
  )
}

/** The scanned project, or a refusal when the caller did not scan it. */
function requireProject(command: string, project: IProject | undefined): IProject {
  return project ?? invalidEdit(command, hostErrorText.dataNeedsProject())
}

/** Scanned page `pageId`, or `EDIT_TARGET_NOT_FOUND`. */
function pageOf(project: IProject, pageId: string): IPage {
  return project.pages.find((page) => page.id === pageId) ?? targetNotFound('page', pageId)
}

/** Every node of the tree below `root`: children, slot subtrees and column cell templates. O(n). */
function allNodes(root: IPageNode): IPageNode[] {
  /** Nodes in visit order. */
  const out: IPageNode[] = []
  /** Nodes still to visit. */
  const stack: IPageNode[] = [root]
  while (stack.length > 0) {
    /** Node being visited. */
    const node = stack.pop() as IPageNode
    out.push(node)
    for (const child of node.children ?? []) stack.push(child)
    for (const slotted of Object.values(node.slots ?? {}))
      if ('id' in slotted) stack.push(slotted as IPageNode)
    /** Declared table columns, whose templates are nodes too. */
    const columns = node.props?.columns
    if (Array.isArray(columns))
      for (const column of columns as { template?: IPageNode }[])
        if (column?.template !== undefined) stack.push(column.template)
  }
  return out
}

/** Short name of the unit a binding reads, as shown in refusals (`derive "visible-orders"`). */
function sourceName(binding: IBinding): string {
  if ('store' in binding) return `store "${binding.store}"`
  if ('derive' in binding) return `derive "${binding.derive}"`
  if ('resource' in binding) return `resource "${binding.resource}"`
  return JSON.stringify(binding)
}

/**
 * Executes `columns-from-source {page, nodeId}`: one column per scalar field of the item type of
 * the node's bound `rows` or `source`, in declaration order, each headed by a new message whose
 * text is the field name. Refuses, before writing anything, a node with no bound source and a
 * source whose item type is not a known object. The result carries the replaced `columns` as
 * `previousValue`.
 */
export function executeColumnsFromSource(
  projectRoot: string,
  payload: Readonly<Record<string, unknown>>,
  scanned: IProject | undefined,
  runTree: ITreeCommandRunner
): IEditCommandResult {
  /** Command name used in refusals. */
  const command = DATA_EDIT_COMMANDS['columns-from-source']
  /** Scanned project. */
  const project = requireProject(command, scanned)
  /** Target page id. */
  const pageId = requireString(payload, 'page', command)
  /** Target table node id. */
  const nodeId = requireString(payload, 'nodeId', command)
  /** Target table node. */
  const node =
    allNodes(pageOf(project, pageId).root).find((n) => n.id === nodeId) ??
    targetNotFound('node', nodeId)
  /** Bound source of the rows. */
  const source = node.bind?.rows ?? node.bind?.source
  if (source === undefined) return invalidEdit(command, hostErrorText.dataNoRowsSource(nodeId))
  /** Item shape of the source. */
  const item = arrayItemShape(bindingShape({ unitTypes: projectUnitTypes(project) }, source))
  /** Scalar item fields, in declaration order. */
  const fields =
    item?.kind === 'object'
      ? Object.keys(item.fields).filter((f) => isScalarShape(item.fields[f] ?? item))
      : []
  if (fields.length === 0)
    return invalidEdit(command, hostErrorText.dataItemUnknown(sourceName(source)))
  /** Header messages, one per field. */
  const written = addGeneratedMessages(
    projectRoot,
    fields.map((field) => ({
      baseKey: `${pageId}.${nodeId}.columns.${field}`,
      text: { en: field }
    }))
  )
  /** Tree edit replacing the columns. */
  const result = runTree('set-prop', {
    page: pageId,
    nodeId,
    name: 'columns',
    value: fields.map((field, i) => ({ field, header: { $t: written.keys[i] } }))
  })
  return {
    ...result,
    command,
    files: [...(result.files ?? [result.file]), written.file],
    previousValue: result.previousValue ?? null
  }
}

/** Returns `base`, or `base-2`, `base-3`, ... when taken; records the id as taken. */
function allocateId(used: Set<string>, base: string): string {
  /** Candidate id. */
  let id = base
  for (let n = 2; used.has(id); n += 1) id = `${base}-${n}`
  used.add(id)
  return id
}

/**
 * Field group of one model field: label, control and error, or undefined for a field type without a
 * control.
 */
function fieldGroup(
  used: Set<string>,
  field: string,
  spec: IModelFieldSpec,
  labelKey: string,
  optionKeys: readonly string[]
): IGeneratedNode | undefined {
  /** Control of the field type. */
  const control = CONTROL_BY_TYPE[spec.type]
  if (control === undefined && spec.type !== 'enum') return undefined
  return {
    id: allocateId(used, `${field}-group`),
    part: 'shadcn:stack',
    props: { direction: 'column', gap: '1.5' },
    children: [
      {
        id: allocateId(used, `${field}-label`),
        part: 'shadcn:label',
        props: { text: { $t: labelKey } },
        bind: { htmlFor: { $field: field, select: 'controlId' } }
      },
      control === undefined
        ? enumControl(used, field, spec.options ?? [], optionKeys)
        : {
            id: allocateId(used, `${field}-control`),
            field,
            part: control.part,
            ...(control.props === undefined ? {} : { props: { ...control.props } })
          },
      {
        id: allocateId(used, `${field}-error`),
        part: 'shadcn:field-error',
        bind: {
          message: { $field: field, select: 'error' },
          errorId: { $field: field, select: 'errorId' }
        }
      }
    ]
  }
}

/**
 * Select control of enum field `field`: a trigger, then a list holding one item per option, each
 * item's text the message key in `optionKeys` at the same index.
 */
function enumControl(
  used: Set<string>,
  field: string,
  options: readonly string[],
  optionKeys: readonly string[]
): IGeneratedNode {
  return {
    id: allocateId(used, `${field}-control`),
    field,
    part: 'shadcn:select',
    children: [
      { id: allocateId(used, `${field}-trigger`), part: 'shadcn:select-trigger' },
      {
        id: allocateId(used, `${field}-options`),
        part: 'shadcn:select-content',
        children: options.map((value, i) => ({
          id: allocateId(used, `${field}-option`),
          part: 'shadcn:select-item',
          props: { value, text: { $t: optionKeys[i] } }
        }))
      }
    ]
  }
}

/** Press chain of the submit button: submit the form, then run `effect` with the values. */
function submitChain(effect: string | undefined): Record<string, unknown> {
  return {
    press: {
      steps: [
        {
          submitForm: true,
          ...(effect === undefined
            ? {}
            : {
                // oxlint-disable-next-line unicorn/no-thenable -- `then` is the step-chain key of the page contract, never awaited.
                then: [{ when: { $result: 'ok' }, effect, args: { values: { $result: 'values' } } }]
              })
        }
      ]
    }
  }
}

/** Validated input of `generate-form`. */
type IFormRequest = {
  readonly pageId: string
  readonly parentId: string
  readonly model: string
  readonly effect?: string
  readonly fields: Readonly<Record<string, IModelFieldSpec>>
  readonly used: Set<string>
}

/** Reads and checks the `generate-form` payload against the project; refuses before any write. */
function formRequest(project: IProject, payload: Readonly<Record<string, unknown>>): IFormRequest {
  /** Command name used in refusals. */
  const command = DATA_EDIT_COMMANDS['generate-form']
  /** Target page id. */
  const pageId = requireString(payload, 'page', command)
  /** Parent node id. */
  const parentId = requireString(payload, 'parentId', command)
  /** Model id. */
  const model = requireString(payload, 'model', command)
  /** Optional effect run after a valid submit. */
  const effect =
    typeof payload.submitEffect === 'string' && payload.submitEffect.length > 0
      ? payload.submitEffect
      : undefined
  /** Every node id of the page. */
  const used = new Set(allNodes(pageOf(project, pageId).root).map((n) => n.id))
  if (!used.has(parentId)) targetNotFound('node', parentId)
  /** Model unit. */
  const unit = project.units.get(`model:${model}`)
  if (unit === undefined) invalidEdit(command, hostErrorText.dataUnknownUnit('model', model))
  if (effect !== undefined && !project.units.has(`effect:${effect}`))
    invalidEdit(command, hostErrorText.dataUnknownUnit('effect', effect))
  /** Declared model fields. */
  const fields = ((unit.config as { fields?: Record<string, IModelFieldSpec> }).fields ??
    {}) as Readonly<Record<string, IModelFieldSpec>>
  return { pageId, parentId, model, effect, fields, used }
}

/**
 * Executes `generate-form {page, parentId, model, submitEffect?}`: adds under the parent a node
 * with `form: { model }` holding, per model field in declaration order, a label, a control chosen
 * by the field type and an error; then a live region for the form announcement and a submit button
 * whose press submits the form and, on success, runs the effect with the values. A field without a
 * label gets a new message with its name; the button text is a new message. `array` and `object`
 * fields are skipped and listed in `skipped`. Refuses an unknown page, parent, model or effect
 * before writing anything. The result names the form node in `id` and has `previousValue: null`.
 */
export function executeGenerateForm(
  projectRoot: string,
  payload: Readonly<Record<string, unknown>>,
  scanned: IProject | undefined,
  runTree: ITreeCommandRunner
): IEditCommandResult {
  /** Command name. */
  const command = DATA_EDIT_COMMANDS['generate-form']
  /** Checked request. */
  const request = formRequest(requireProject(command, scanned), payload)
  /** Form node id. */
  const formId = allocateId(request.used, `${request.model}-form`)
  /** Fields without a label key, which get a message with their name. */
  const unlabelled = Object.keys(request.fields).filter(
    (f) => request.fields[f]?.label === undefined
  )
  /** Enum fields and each option, in order, whose texts become messages. */
  const options = Object.entries(request.fields).flatMap(([field, spec]) =>
    spec.type === 'enum' ? (spec.options ?? []).map((option) => ({ field, option })) : []
  )
  /** Messages to add: the unlabelled fields, the enum options, then the submit text. */
  const messages: IGeneratedMessage[] = [
    ...unlabelled.map((field) => ({
      baseKey: `${request.pageId}.${formId}.${field}`,
      text: { en: field }
    })),
    ...options.map(({ field, option }) => ({
      baseKey: `${request.pageId}.${formId}.${field}.${option}`,
      text: { en: option }
    })),
    { baseKey: `${request.pageId}.${formId}.submit`, text: generatedText.submitLabel }
  ]
  /** Written messages. */
  const written = addGeneratedMessages(projectRoot, messages)
  /** Label key of each unlabelled field. */
  const newKeys = new Map(unlabelled.map((field, i) => [field, written.keys[i] as string]))
  /** Option message keys of each enum field, in option order. */
  const optionKeys = new Map<string, string[]>()
  for (const [i, { field }] of options.entries()) {
    /** Keys of the field so far. */
    const keys = optionKeys.get(field) ?? []
    keys.push(written.keys[unlabelled.length + i] as string)
    optionKeys.set(field, keys)
  }
  /** Field groups. */
  const groups: IGeneratedNode[] = []
  /** Fields without a control. */
  const skipped: string[] = []
  for (const [field, spec] of Object.entries(request.fields)) {
    /** Group of the field, when it has a control. */
    const group = fieldGroup(
      request.used,
      field,
      spec,
      spec.label ?? (newKeys.get(field) as string),
      optionKeys.get(field) ?? []
    )
    if (group === undefined) skipped.push(field)
    else groups.push(group)
  }
  /** Tree edit adding the form. */
  const result = runTree('add-node', {
    page: request.pageId,
    parentId: request.parentId,
    node: {
      id: formId,
      part: 'shadcn:stack',
      props: { direction: 'column', gap: '4' },
      form: { model: request.model },
      children: [
        ...groups,
        {
          id: allocateId(request.used, `${formId}-announcement`),
          part: 'shadcn:live-region',
          props: { tone: 'error' },
          bind: { message: { $form: 'announcement' } }
        },
        {
          id: allocateId(request.used, `${formId}-submit`),
          part: 'shadcn:button',
          props: { label: { $t: written.keys[written.keys.length - 1] } },
          on: submitChain(request.effect)
        }
      ]
    }
  })
  return {
    ...result,
    command,
    id: formId,
    files: [...(result.files ?? [result.file]), written.file],
    previousValue: null,
    skipped
  }
}
