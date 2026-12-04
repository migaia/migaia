/**
 * Argument controls of one step row: what each catalog argument edits with (a select, unit chips, a
 * zh/en pair, a checkbox, an input, or a nested step list) and the values the control shows, typed
 * drafts included. Every item carries every field, so the page template binds one shape.
 */
import { defineHelper, type IStepArgSpec } from '@migaia/part-host'
import { readStepArg, resolveI18nField, type IStepRecord } from '@migaia/part-plugin-studio'
import { argChoices, type IStepArgContext } from './step-arg-choices.ts'
import { stepListView } from './step-lists.ts'
import { addChoices, isUnitKind, unitChips } from './step-unit-list.ts'
import { stepOwner, type IStepPath } from './step-path.ts'
import { draftTextValues } from './text-draft.ts'
import { looseJsonText } from './step-values.ts'

/** Zh/en values a text argument shows: the typed draft, else the stored text. */
function textValues(step: IStepRecord, name: string, owner: string, ctx: IStepArgContext) {
  /** Stored text as catalog values. */
  const known = resolveI18nField(ctx.messageUnits, readStepArg(step, name))
  return draftTextValues(ctx.textDraft, owner, name, { zh: known.zh, en: known.en })
}

/**
 * Control item of argument `arg` of the step at `path`; `testId` and `label` override the catalog
 * ones (control-flow fields).
 */
export function argItem(
  arg: IStepArgSpec,
  step: IStepRecord,
  path: IStepPath,
  ctx: IStepArgContext,
  shown: { readonly testId: string; readonly label: string }
) {
  /** Stored value. */
  const value = readStepArg(step, arg.name)
  /** Draft owner of the step. */
  const owner = stepOwner(ctx.nodeId, ctx.event, path)
  /** Unit argument holding several ids. */
  const isUnitList = arg.multiple === true && isUnitKind(arg.kind)
  /** Chosen ids of a unit list. */
  const ids =
    isUnitList && Array.isArray(value)
      ? value.filter((id): id is string => typeof id === 'string')
      : []
  /** Select choices, when the argument is a select. */
  const select = isUnitList ? undefined : argChoices(arg, step, value, ctx)
  /** Zh/en values of a text argument. */
  const text =
    arg.kind === 'text'
      ? textValues(step, arg.name, owner, ctx)
      : { zh: '', en: '', changed: false }
  /** True while the input shows typed text. */
  const drafted = ctx.inputDraft.owner === owner && ctx.inputDraft.name === arg.name
  /** Plain input argument. */
  const isInput =
    !isUnitList &&
    select === undefined &&
    arg.kind !== 'text' &&
    arg.kind !== 'boolean' &&
    arg.kind !== 'steps'
  return {
    key: arg.name,
    event: ctx.event,
    path,
    name: arg.name,
    kind: arg.kind,
    label: shown.label,
    title: arg.name,
    testId: shown.testId,
    isSelect: select !== undefined,
    value: select?.value ?? '',
    choices: select?.choices ?? [],
    mono: arg.kind === 'store-path' || arg.kind === 'value',
    isUnitList,
    chips: unitChips(ids, ctx, arg, path),
    addChoices: isUnitList ? addChoices(ids, ctx, arg.kind) : [],
    isText: arg.kind === 'text',
    owner,
    testIdZh: `${shown.testId}-zh`,
    testIdEn: `${shown.testId}-en`,
    ...text,
    isCheckbox: arg.kind === 'boolean',
    checked: value === true,
    isInput,
    inputType: arg.kind === 'number' ? 'number' : 'text',
    inputText: drafted ? ctx.inputDraft.text : looseJsonText(value),
    isList: arg.kind === 'steps',
    ...stepListView([...path, ...arg.name.split('.')], ctx)
  }
}

export default defineHelper({})
