/**
 * Event-chain step editor (`studio:event-step-row`): one row per step (`data-testid="event-step"`,
 * `data-step-type`) with a form built from the step catalog, a drag handle, and a collapsed "more"
 * area for control flow (`when`, `then`, `else`, `catch`, `into`, `schedule`). Nested step lists
 * (`then`, `else`, `all`, `transaction.steps`) use the same list and row, so every depth edits the
 * same way. An effect step links to its source and opens the inline code editor.
 */
import { useState, type DragEvent, type ReactElement } from 'react'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import {
  definePart,
  normalizeUiLocale,
  STEP_ARG_LABELS,
  STEP_CATALOG,
  type IRootProps,
  type IStepArgSpec,
  type IStepText,
  type IStepType
} from '@migaia/part-host'
import { reorderChainSteps } from '../../form/events.ts'
import { studioMessages } from '../../studio-helpers/messages.ts'
import {
  followMove,
  newStep,
  readStepArg,
  stepListKey,
  stepTypeOf,
  writeStepArg,
  type IStepRecord
} from '../../studio-helpers/step-forms.ts'
import type { IChain, INodePatch, IStep, IUnit } from '../../studio-helpers/types.ts'
import { StudioStepPalette } from '../event-chain-row/step-palette.tsx'
import { StepArgControl } from './step-arg-control.tsx'
import {
  STEP_DRAG_TYPE,
  type IEditCodeDetail,
  type IStepEditContext,
  type IStepPath,
  type IStepTextDetail
} from './step-context.ts'

/** Props accepted by `StudioEventStepRow` (one top-level step of a chain). */
type IEventStepRowProps = {
  readonly event?: string
  readonly chain?: IChain
  readonly step?: IStep
  readonly index?: number
  readonly effects?: readonly IUnit[]
  readonly stores?: readonly IUnit[]
  readonly resources?: readonly IUnit[]
  readonly messageUnits?: readonly IUnit[]
  readonly storeShapes?: Readonly<Record<string, readonly string[]>>
  readonly locale?: 'en' | 'zh'
  readonly readOnly?: boolean
  readonly onPatch?: (patch: INodePatch) => void
  readonly onText?: (detail: IStepTextDetail) => void
  readonly onEditCode?: (detail: IEditCodeDetail) => void
} & IRootProps

/** Props of one step row inside a list. */
type IStepRowProps = {
  readonly ctx: IStepEditContext
  readonly step: IStepRecord
  readonly index: number
  /** Path from the chain to this step. */
  readonly path: IStepPath
  /** Key of the list holding the row, so a drag only reorders inside its own list. */
  readonly listKey: string
  /** Replaces the step; `undefined` removes it. */
  readonly onStep: (next: IStepRecord | undefined) => void
  /** Moves the step dragged from index `from` of the same list to this row. */
  readonly onDropFrom: (from: number) => void
  /** True while the row's control-flow fields ("more") are open. */
  readonly more: boolean
  /** Opens or closes the row's control-flow fields. */
  readonly onMore: (open: boolean) => void
}

/** Props of a step list. */
export type IStepListProps = {
  readonly ctx: IStepEditContext
  readonly steps: readonly IStepRecord[]
  /** Path from the chain to the list (`['steps']`, `[..., 'then']`). */
  readonly basePath: IStepPath
  readonly testId?: string
  readonly onChange: (steps: IStepRecord[]) => void
}

export default definePart({
  examples: [{ event: 'event-step-row' }],
  library: 'studio',
  component: 'StudioEventStepRow',
  props: {
    event: 'string',
    chain: 'object',
    step: 'object',
    index: 'number',
    effects: 'array',
    stores: 'array',
    resources: 'array',
    messageUnits: 'array',
    storeShapes: 'object',
    locale: 'string',
    readOnly: 'boolean'
  },
  events: ['patch', 'text', 'editCode'],
  eventPayloads: { patch: 'studio-action', text: 'studio-action', editCode: 'studio-action' }
})

/** `list` with item `index` replaced by `next`, or removed when `next` is undefined. */
function replaceAt(
  list: readonly IStepRecord[],
  index: number,
  next: IStepRecord | undefined
): IStepRecord[] {
  /** Rebuilt list. */
  const out: IStepRecord[] = []
  for (let i = 0; i < list.length; i += 1) {
    if (i !== index) out.push(list[i])
    else if (next !== undefined) out.push(next)
  }
  return out
}

/** `list` with the item at `from` moved to `to`, through the chain reorder helper. */
function moveStep(list: readonly IStepRecord[], from: number, to: number): IStepRecord[] {
  /** Steps as the reorder helper types them. */
  const steps = list as unknown as Parameters<typeof reorderChainSteps>[0]['steps']
  return [...reorderChainSteps({ steps }, from, to).steps] as unknown as IStepRecord[]
}

/**
 * `next` with the discriminant of `type` kept: clearing the argument that names the step type would
 * leave a step no form can show, so it is written as an empty value instead.
 */
function keepStepType(type: IStepType | undefined, next: IStepRecord): IStepRecord {
  if (type === undefined || stepTypeOf(next) !== undefined) return next
  return { [type]: '', ...next }
}

/** Starts dragging step `index` of list `listKey`. */
function startStepDrag(event: DragEvent<HTMLElement>, listKey: string, index: number): void {
  event.dataTransfer.setData(STEP_DRAG_TYPE, `${listKey}|${index}`)
  event.dataTransfer.effectAllowed = 'move'
}

/** Lets a step row accept a dragged step. */
function allowStepDrop(event: DragEvent<HTMLElement>): void {
  if (event.dataTransfer.types.includes(STEP_DRAG_TYPE)) event.preventDefault()
}

/** Index of the step dropped on a row of list `listKey`, or `undefined` for another list. */
function droppedIndex(event: DragEvent<HTMLElement>, listKey: string): number | undefined {
  /** `<list key>|<index>` written when the drag started. */
  const data = event.dataTransfer.getData(STEP_DRAG_TYPE)
  /** Separator position. */
  const bar = data.lastIndexOf('|')
  if (bar < 0 || data.slice(0, bar) !== listKey) return undefined
  event.preventDefault()
  return Number(data.slice(bar + 1))
}

/** Nested step list stored under `key` of `step` (`then`, `all`, `transaction.steps`, ...). */
function NestedSteps(props: {
  readonly ctx: IStepEditContext
  readonly step: IStepRecord
  readonly path: IStepPath
  readonly argName: string
  readonly testId: string
  readonly onStep: (next: IStepRecord) => void
}): ReactElement {
  /** Stored list. */
  const raw = readStepArg(props.step, props.argName)
  return (
    <StepList
      ctx={props.ctx}
      steps={Array.isArray(raw) ? (raw as IStepRecord[]) : []}
      basePath={[...props.path, ...props.argName.split('.')]}
      testId={props.testId}
      onChange={(steps) => props.onStep(writeStepArg(props.step, props.argName, steps))}
    />
  )
}

/** Localized label of argument `name`, or the name itself when the catalog has no label for it. */
function argLabel(name: string, locale: 'en' | 'zh'): string {
  return (STEP_ARG_LABELS as Readonly<Record<string, IStepText>>)[name]?.[locale] ?? name
}

/** One catalog argument: label plus its control, or a nested list for `steps` arguments. */
function ArgField(props: {
  readonly ctx: IStepEditContext
  readonly arg: IStepArgSpec
  readonly step: IStepRecord
  readonly path: IStepPath
  readonly onStep: (next: IStepRecord) => void
}): ReactElement {
  return (
    <label className="flex min-w-0 items-start gap-1">
      <span
        title={props.arg.name}
        className="w-20 shrink-0 truncate pt-1 text-[10px] text-muted-foreground"
      >
        {argLabel(props.arg.name, props.ctx.locale)}
      </span>
      {props.arg.kind === 'steps' ? (
        <NestedSteps
          ctx={props.ctx}
          step={props.step}
          path={props.path}
          argName={props.arg.name}
          testId={`step-arg-${props.arg.name.replaceAll('.', '-')}`}
          onStep={props.onStep}
        />
      ) : (
        <StepArgControl
          ctx={props.ctx}
          arg={props.arg}
          step={props.step}
          path={props.path}
          onStep={props.onStep}
        />
      )}
    </label>
  )
}

/** Control-flow fields of a step, shown under "more". */
function FlowFields(props: {
  readonly ctx: IStepEditContext
  readonly step: IStepRecord
  readonly path: IStepPath
  readonly onStep: (next: IStepRecord) => void
}): ReactElement {
  /** Localized studio messages. */
  const t = studioMessages[props.ctx.locale]
  return (
    <div className="flex flex-col gap-1 border-l border-border pl-2">
      <FlowValue {...props} field="when" testId="step-when" label={t.stepFlowWhen} />
      <div className="flex flex-col gap-0.5">
        <span className="text-[10px] text-muted-foreground">{t.stepFlowThen}</span>
        <NestedSteps {...props} argName="then" testId="step-then" />
      </div>
      <div className="flex flex-col gap-0.5">
        <span className="text-[10px] text-muted-foreground">{t.stepFlowElse}</span>
        <NestedSteps {...props} argName="else" testId="step-else" />
      </div>
      <FlowValue {...props} field="catch" testId="step-catch" label={t.stepFlowCatch} />
      <FlowValue {...props} field="into" testId="step-into" label={t.stepFlowInto} />
      <FlowValue {...props} field="schedule" testId="step-schedule" label={t.stepFlowSchedule} />
    </div>
  )
}

/** One control-flow field edited as a value (JSON, or plain text when it is not JSON). */
function FlowValue(props: {
  readonly ctx: IStepEditContext
  readonly step: IStepRecord
  readonly path: IStepPath
  readonly field: string
  readonly testId: string
  readonly label: string
  readonly onStep: (next: IStepRecord) => void
}): ReactElement {
  return (
    <label className="flex min-w-0 items-center gap-1">
      <span className="w-16 shrink-0 text-[10px] text-muted-foreground">{props.label}</span>
      <span data-testid={props.testId} className="flex min-w-0 flex-1">
        <StepArgControl
          ctx={props.ctx}
          arg={{ name: props.field, kind: 'value' }}
          step={props.step}
          path={props.path}
          onStep={props.onStep}
        />
      </span>
    </label>
  )
}

/** Source link and inline code button of an effect step. */
function EffectTools(props: {
  readonly ctx: IStepEditContext
  readonly step: IStepRecord
}): ReactElement | null {
  /** Effect id of the step. */
  const id = props.step.effect
  if (typeof id !== 'string' || id.length === 0) return null
  /** Localized studio messages. */
  const t = studioMessages[props.ctx.locale]
  /** Effect unit of the step. */
  let unit: IUnit | undefined
  for (const effect of props.ctx.effects) if (effect.id === id) unit = effect
  return (
    <span className="flex shrink-0 items-center gap-1">
      {unit?.sourceUrl !== undefined ? (
        <a
          data-testid="step-open-source"
          href={unit.sourceUrl}
          title={t.stepOpenSource}
          className="text-[10px] text-primary underline-offset-2 hover:underline"
        >
          {t.stepOpenSource}
        </a>
      ) : null}
      <Button
        type="button"
        size="xs"
        variant="ghost"
        data-testid="step-edit-code"
        disabled={props.ctx.readOnly}
        onClick={() => props.ctx.onEditCode?.({ kind: 'effect', id })}
      >
        {t.stepEditCode}
      </Button>
    </span>
  )
}

/** One step row: header with type, drag handle and remove; the argument form; "more". */
function StepRow(props: IStepRowProps): ReactElement {
  /** True while the control-flow fields are shown. */
  const more = props.more
  /** Localized studio messages. */
  const t = studioMessages[props.ctx.locale]
  /** Catalog type of the step. */
  const type = stepTypeOf(props.step)
  /** Catalog arguments of the type. */
  const args: readonly IStepArgSpec[] = type === undefined ? [] : STEP_CATALOG[type].args
  return (
    <div
      data-testid="event-step"
      data-step-type={type ?? ''}
      className="flex min-w-0 flex-col gap-1 rounded bg-muted/50 p-1.5"
      onDragOver={allowStepDrop}
      onDrop={(e) => {
        /** Index of the dropped step, if it comes from this list. */
        const from = droppedIndex(e, props.listKey)
        if (from !== undefined) props.onDropFrom(from)
      }}
    >
      <div className="flex items-center gap-1">
        <span
          data-testid="step-drag-handle"
          draggable={!props.ctx.readOnly}
          title={t.stepDrag}
          aria-label={t.stepDrag}
          className="cursor-grab select-none px-0.5 text-muted-foreground"
          onDragStart={(e) => startStepDrag(e, props.listKey, props.index)}
        >
          ⋮⋮
        </span>
        <span className="min-w-0 flex-1 truncate text-[11px] font-medium">
          {type === undefined ? '' : STEP_CATALOG[type].title[props.ctx.locale]}
        </span>
        {type === 'effect' ? <EffectTools ctx={props.ctx} step={props.step} /> : null}
        <Button
          type="button"
          size="xs"
          variant="ghost"
          data-testid="step-more"
          aria-expanded={more}
          onClick={() => props.onMore(!more)}
        >
          {t.stepMore}
        </Button>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          aria-label={t.stepRemove}
          disabled={props.ctx.readOnly}
          onClick={() => props.onStep(undefined)}
        >
          ×
        </Button>
      </div>
      {args.map((arg) => (
        <ArgField
          key={arg.name}
          ctx={props.ctx}
          arg={arg}
          step={props.step}
          path={props.path}
          onStep={(next) => props.onStep(keepStepType(type, next))}
        />
      ))}
      {more ? (
        <FlowFields
          ctx={props.ctx}
          step={props.step}
          path={props.path}
          onStep={(next) => props.onStep(keepStepType(type, next))}
        />
      ) : null}
    </div>
  )
}

/** First id of `units`, if any. */
function firstId(units: readonly IUnit[]): string | undefined {
  return units[0]?.id
}

/** Ordered step rows with drag reordering and an "add step" palette. */
export function StepList(props: IStepListProps): ReactElement {
  const [open, setOpen] = useState(false)
  /** Index of the row whose control-flow fields are open; it follows its step across moves. */
  const [moreAt, setMoreAt] = useState<number | undefined>(undefined)
  /** Localized studio messages. */
  const t = studioMessages[props.ctx.locale]
  /** Key of this list among all chains' lists. */
  const listKey = stepListKey(props.ctx.event, props.basePath)
  return (
    <div data-testid={props.testId} className="flex min-w-0 flex-1 flex-col gap-1">
      {props.steps.map((step, i) => (
        <StepRow
          key={`${listKey}.${i}`}
          ctx={props.ctx}
          step={step}
          index={i}
          path={[...props.basePath, i]}
          listKey={listKey}
          more={moreAt === i}
          onMore={(on) => setMoreAt(on ? i : undefined)}
          onStep={(next) => {
            if (next === undefined) setMoreAt(undefined)
            props.onChange(replaceAt(props.steps, i, next))
          }}
          onDropFrom={(from) => {
            setMoreAt(followMove(moreAt, from, i))
            props.onChange(moveStep(props.steps, from, i))
          }}
        />
      ))}
      <Button
        type="button"
        size="xs"
        variant="outline"
        data-testid="step-add"
        aria-expanded={open}
        disabled={props.ctx.readOnly}
        className="self-start text-[11px]"
        onClick={() => setOpen(!open)}
      >
        {t.stepAdd}
      </Button>
      <StudioStepPalette
        locale={props.ctx.locale}
        open={open}
        onPick={(type) => {
          setOpen(false)
          props.onChange([
            ...props.steps,
            newStep(type, {
              effect: firstId(props.ctx.effects),
              store: firstId(props.ctx.stores),
              resource: firstId(props.ctx.resources)
            })
          ])
        }}
      />
    </div>
  )
}

/** Shared editing inputs built from the step row props. */
export function stepEditContext(props: IEventStepRowProps, event: string): IStepEditContext {
  return {
    event,
    effects: props.effects ?? [],
    stores: props.stores ?? [],
    resources: props.resources ?? [],
    messageUnits: props.messageUnits ?? [],
    storeShapes: props.storeShapes ?? {},
    locale: normalizeUiLocale(props.locale),
    readOnly: Boolean(props.readOnly),
    onText: props.onText,
    onEditCode: props.onEditCode
  }
}

/** One top-level step of a chain, writing the whole chain back through `onPatch`. */
export function StudioEventStepRow(props: IEventStepRowProps) {
  /** True while the row's control-flow fields are open. */
  const [more, setMore] = useState(false)
  const { event, chain, step } = props
  if (!event || !chain || !step) return null
  /** Index of the step in the chain. */
  const index = props.index ?? 0
  return (
    <div {...(props.attrs as object)} style={props.style} className="min-w-0">
      <StepRow
        ctx={stepEditContext(props, event)}
        step={step as IStepRecord}
        index={index}
        path={['steps', index]}
        listKey={stepListKey(event, ['steps'])}
        more={more}
        onMore={setMore}
        onStep={(next) =>
          props.onPatch?.({
            op: 'event-chain',
            event,
            chain: {
              ...chain,
              steps: replaceAt(
                chain.steps as unknown as IStepRecord[],
                index,
                next
              ) as unknown as IStep[]
            },
            immediate: true
          })
        }
        onDropFrom={(from) =>
          props.onPatch?.({
            op: 'event-chain',
            event,
            chain: {
              ...chain,
              steps: moveStep(
                chain.steps as unknown as IStepRecord[],
                from,
                index
              ) as unknown as IStep[]
            },
            immediate: true
          })
        }
      />
    </div>
  )
}
