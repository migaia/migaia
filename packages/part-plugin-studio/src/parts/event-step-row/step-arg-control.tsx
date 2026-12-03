/**
 * One argument control of a step form, chosen by the catalog argument kind: unit selects, a store
 * field select, zh/en message inputs for text, plain inputs for strings, routes and numbers, an
 * option select, a checkbox, and a JSON input only for `value` and `condition` arguments. Nested
 * step lists (`steps`) are rendered by the step row, not here.
 */
import type { FocusEvent, KeyboardEvent, ReactElement } from 'react'
import type { IStepArgSpec } from '@migaia/part-host'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Checkbox } from '@migaia/part-plugin-shadcn/ui/checkbox'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import { resolvePartDisplayInfo } from '@migaia/part-host'
import { resolveI18nField } from '../../studio-helpers/i18n-catalog.ts'
import { I18nInputPair } from '../../studio-helpers/i18n-input-pair.tsx'
import { studioMessages } from '../../studio-helpers/messages.ts'
import {
  optionLabel,
  readStepArg,
  stepArgTestId,
  writeStepArg,
  type IStepRecord
} from '../../studio-helpers/step-forms.ts'
import type { IUnit } from '../../studio-helpers/types.ts'
import type { IStepEditContext, IStepPath } from './step-context.ts'

/** Select value standing for "argument not set" (a select item cannot carry an empty value). */
const ARG_NONE = '__none__'

/** Props of one argument control. */
export type IStepArgControlProps = {
  readonly ctx: IStepEditContext
  readonly arg: IStepArgSpec
  readonly step: IStepRecord
  readonly path: IStepPath
  readonly onStep: (next: IStepRecord) => void
}

/** Units an argument of `kind` chooses from. */
function unitsFor(ctx: IStepEditContext, kind: IStepArgSpec['kind']): readonly IUnit[] {
  if (kind === 'effect') return ctx.effects
  if (kind === 'resource') return ctx.resources
  return ctx.stores
}

/** Localized title of a unit, its id when it has none. */
function unitLabel(unit: IUnit, locale: 'en' | 'zh'): string {
  return resolvePartDisplayInfo({ id: unit.id, config: unit.config }, locale).label
}

/** Name of the sibling `store` argument of a `store-path` argument (`set.select` → `set.store`). */
function siblingStoreArg(name: string): string {
  /** Last dot of the name. */
  const dot = name.lastIndexOf('.')
  return dot < 0 ? 'store' : `${name.slice(0, dot)}.store`
}

/** Value written for a raw JSON input: parsed JSON, else the raw text; blank deletes. */
function parseLooseJson(raw: string): unknown {
  /** Input without surrounding blanks. */
  const text = raw.trim()
  if (text.length === 0) return undefined
  try {
    return JSON.parse(text) as unknown
  } catch {
    // Not JSON: keep the text as a string value.
    return text
  }
}

/** Text shown in a JSON input for a stored value. */
function looseJsonText(value: unknown): string {
  if (value === undefined) return ''
  return typeof value === 'string' ? value : JSON.stringify(value)
}

/** Blurs an input on Enter, so blur is the one commit path. */
function blurOnEnter(event: KeyboardEvent<HTMLInputElement>): void {
  if (event.key === 'Enter') event.currentTarget.blur()
}

/** Writes the committed value of a plain input, unless it did not change. */
function commitInput(
  props: IStepArgControlProps,
  event: FocusEvent<HTMLInputElement>,
  parse: (raw: string) => unknown
): void {
  /** Parsed value of the input. */
  const next = parse(event.currentTarget.value)
  if (JSON.stringify(next) === JSON.stringify(readStepArg(props.step, props.arg.name))) return
  props.onStep(writeStepArg(props.step, props.arg.name, next))
}

/** Plain text value; blank deletes. */
function parseText(raw: string): unknown {
  /** Input without surrounding blanks. */
  const text = raw.trim()
  return text.length === 0 ? undefined : text
}

/** Number value; blank or not a number deletes. */
function parseNumber(raw: string): unknown {
  /** Parsed number. */
  const value = Number(raw)
  return raw.trim().length === 0 || Number.isNaN(value) ? undefined : value
}

/** `ids` without `id`; an empty list stays a list, since the list can be the step discriminant. */
function withoutId(ids: readonly string[], id: string): string[] {
  /** Remaining ids. */
  const rest: string[] = []
  for (const other of ids) if (other !== id) rest.push(other)
  return rest
}

/** Select over units for a single id argument. */
function UnitSelect(props: IStepArgControlProps): ReactElement {
  /** Current id. */
  const value = readStepArg(props.step, props.arg.name)
  /** Selected select value. */
  const selected = typeof value === 'string' && value.length > 0 ? value : ARG_NONE
  return (
    <Select
      value={selected}
      disabled={props.ctx.readOnly}
      onValueChange={(id) =>
        props.onStep(writeStepArg(props.step, props.arg.name, id === ARG_NONE ? undefined : id))
      }
    >
      <SelectTrigger
        size="sm"
        data-testid={stepArgTestId(props.arg.name)}
        className="h-6 min-w-0 flex-1 text-[11px]"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ARG_NONE} className="text-xs">
          {studioMessages[props.ctx.locale].stepNone}
        </SelectItem>
        {unitsFor(props.ctx, props.arg.kind).map((unit) => (
          <SelectItem key={unit.id} value={unit.id} className="text-xs">
            {unitLabel(unit, props.ctx.locale)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Chip label of a chosen id: the unit title, or the id when the project has no such unit. */
function unitChipLabel(unit: IUnit | undefined, id: string, locale: 'en' | 'zh'): string {
  return unit === undefined ? id : unitLabel(unit, locale)
}

/** Chips of chosen ids plus a select adding one, for a `multiple` unit argument. */
function UnitList(props: IStepArgControlProps): ReactElement {
  /** Current ids. */
  const raw = readStepArg(props.step, props.arg.name)
  /** Chosen ids. */
  const ids = Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string') : []
  /** Chosen ids, for the "not chosen yet" filter. */
  const chosen = new Set(ids)
  /** Units the argument offers, by id, for chip labels. */
  const units = new Map(unitsFor(props.ctx, props.arg.kind).map((unit) => [unit.id, unit]))
  return (
    <div data-testid={stepArgTestId(props.arg.name)} className="flex flex-wrap items-center gap-1">
      {ids.map((id) => (
        <Button
          key={id}
          type="button"
          size="xs"
          variant="outline"
          disabled={props.ctx.readOnly}
          className="h-5 px-1 text-[10px]"
          onClick={() => props.onStep(writeStepArg(props.step, props.arg.name, withoutId(ids, id)))}
        >
          {unitChipLabel(units.get(id), id, props.ctx.locale)} ×
        </Button>
      ))}
      <Select
        value=""
        disabled={props.ctx.readOnly}
        onValueChange={(id) =>
          id !== '' && props.onStep(writeStepArg(props.step, props.arg.name, [...ids, id]))
        }
      >
        <SelectTrigger size="sm" className="h-6 w-24 text-[11px]">
          <SelectValue placeholder={studioMessages[props.ctx.locale].stepAddItem} />
        </SelectTrigger>
        <SelectContent>
          {unitsFor(props.ctx, props.arg.kind)
            .filter((unit) => !chosen.has(unit.id))
            .map((unit) => (
              <SelectItem key={unit.id} value={unit.id} className="text-xs">
                {unitLabel(unit, props.ctx.locale)}
              </SelectItem>
            ))}
        </SelectContent>
      </Select>
    </div>
  )
}

/** Select over the fields of the store chosen in the sibling `store` argument. */
function StorePathSelect(props: IStepArgControlProps): ReactElement {
  /** Store chosen next to this argument. */
  const store = readStepArg(props.step, siblingStoreArg(props.arg.name))
  /** Fields of that store. */
  const fields = typeof store === 'string' ? (props.ctx.storeShapes[store] ?? []) : []
  /** Current field. */
  const value = readStepArg(props.step, props.arg.name)
  return (
    <Select
      value={typeof value === 'string' && value.length > 0 ? value : ARG_NONE}
      disabled={props.ctx.readOnly}
      onValueChange={(field) =>
        props.onStep(
          writeStepArg(props.step, props.arg.name, field === ARG_NONE ? undefined : field)
        )
      }
    >
      <SelectTrigger
        size="sm"
        data-testid={stepArgTestId(props.arg.name)}
        className="h-6 min-w-0 flex-1 font-mono text-[11px]"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ARG_NONE} className="text-xs">
          {studioMessages[props.ctx.locale].stepNone}
        </SelectItem>
        {fields.map((field) => (
          <SelectItem key={field} value={field} className="font-mono text-xs">
            {field}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Select over the options of an `enum` argument. */
function EnumSelect(props: IStepArgControlProps): ReactElement {
  /** Current option. */
  const value = readStepArg(props.step, props.arg.name)
  return (
    <Select
      value={typeof value === 'string' ? value : ARG_NONE}
      disabled={props.ctx.readOnly}
      onValueChange={(option) =>
        props.onStep(
          writeStepArg(props.step, props.arg.name, option === ARG_NONE ? undefined : option)
        )
      }
    >
      <SelectTrigger
        size="sm"
        data-testid={stepArgTestId(props.arg.name)}
        className="h-6 min-w-0 flex-1 text-[11px]"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ARG_NONE} className="text-xs">
          {studioMessages[props.ctx.locale].stepNone}
        </SelectItem>
        {(props.arg.options ?? []).map((option) => (
          <SelectItem key={option} value={option} className="text-xs">
            {optionLabel(props.arg.name, option, props.ctx.locale)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Zh/en inputs of a text argument, committed as one message write. */
function TextPair(props: IStepArgControlProps): ReactElement {
  /** Catalog values of the stored text. */
  const values = resolveI18nField(props.ctx.messageUnits, readStepArg(props.step, props.arg.name))
  /** Test id stem of the pair. */
  const testId = stepArgTestId(props.arg.name)
  return (
    <I18nInputPair
      nodeId={`${props.ctx.event}.${props.path.join('.')}`}
      zh={values.zh}
      en={values.en}
      zhTestId={`${testId}-zh`}
      enTestId={`${testId}-en`}
      locale={props.ctx.locale}
      readOnly={props.ctx.readOnly}
      onCommit={(pair) =>
        props.ctx.onText?.({
          kind: 'step',
          event: props.ctx.event,
          path: props.path,
          name: props.arg.name,
          ...pair
        })
      }
    />
  )
}

/** Control of one step argument; `steps` arguments are rendered by the row. */
export function StepArgControl(props: IStepArgControlProps): ReactElement | null {
  /** Argument kind. */
  const kind = props.arg.kind
  /** Current value. */
  const value = readStepArg(props.step, props.arg.name)
  if (kind === 'steps') return null
  if (kind === 'effect' || kind === 'resource' || kind === 'store')
    return props.arg.multiple === true ? <UnitList {...props} /> : <UnitSelect {...props} />
  if (kind === 'store-path') return <StorePathSelect {...props} />
  if (kind === 'enum') return <EnumSelect {...props} />
  if (kind === 'text') return <TextPair {...props} />
  if (kind === 'boolean')
    return (
      <Checkbox
        data-testid={stepArgTestId(props.arg.name)}
        disabled={props.ctx.readOnly}
        checked={value === true}
        onCheckedChange={(checked) =>
          props.onStep(
            writeStepArg(props.step, props.arg.name, checked === true ? true : undefined)
          )
        }
      />
    )
  /** Parser of the committed input text. */
  const parse =
    kind === 'number'
      ? parseNumber
      : kind === 'string' || kind === 'route'
        ? parseText
        : parseLooseJson
  return (
    <Input
      key={looseJsonText(value)}
      data-testid={stepArgTestId(props.arg.name)}
      disabled={props.ctx.readOnly}
      type={kind === 'number' ? 'number' : 'text'}
      defaultValue={looseJsonText(value)}
      className={`h-6 min-w-0 flex-1 text-[11px] ${kind === 'value' || kind === 'condition' ? 'font-mono' : ''}`}
      onKeyDown={blurOnEnter}
      onBlur={(e) => commitInput(props, e, parse)}
    />
  )
}
