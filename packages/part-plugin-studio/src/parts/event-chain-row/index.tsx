/**
 * Single inspector event chain row (`studio:event-chain-row`, `data-testid="chain-<event>"`): edits
 * modifiers (`ModifierChip`) and ordered steps (`StepList`), which adds any step type from the
 * catalog palette. Text arguments leave as `text` events (written as messages), code editing as
 * `editCode` events.
 */
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import { addChainModifier } from '../../runtime-entry.ts'
import { studioMessages } from '../../studio-helpers/messages.ts'
import type { IStepRecord } from '../../studio-helpers/step-forms.ts'
import type { IChain, IEventChainRow, INodePatch, IStep } from '../../studio-helpers/types.ts'
import { StepList, stepEditContext } from '../event-step-row/index.tsx'
import type { IEditCodeDetail, IStepTextDetail } from '../event-step-row/step-context.ts'
import { ModifierChip } from './modifier-chip.tsx'

/** Props accepted by `StudioEventChainRow`. */
type IEventChainRowProps = {
  readonly item?: IEventChainRow
  readonly locale?: 'en' | 'zh'
  readonly readOnly?: boolean
  readonly onPatch?: (patch: INodePatch) => void
  readonly onText?: (detail: IStepTextDetail) => void
  readonly onEditCode?: (detail: IEditCodeDetail) => void
} & IRootProps

/** Message catalog keys for standard part event trigger names. */
type IEventLabelKey =
  | 'eventPress'
  | 'eventClick'
  | 'eventChange'
  | 'eventSubmit'
  | 'eventRowClick'
  | 'eventOpenChange'
  | 'eventSelect'
  | 'eventClose'
  | 'eventBlur'
  | 'eventFocus'
  | 'eventInput'
  | 'eventSearch'

/** Lookup table from canonical event name to its localized `studioMessages` key. */
const EVENT_LABEL_KEY: Readonly<Record<string, IEventLabelKey>> = {
  press: 'eventPress',
  click: 'eventClick',
  change: 'eventChange',
  submit: 'eventSubmit',
  rowClick: 'eventRowClick',
  openChange: 'eventOpenChange',
  select: 'eventSelect',
  close: 'eventClose',
  blur: 'eventBlur',
  focus: 'eventFocus',
  input: 'eventInput',
  search: 'eventSearch'
}

/** Formats an event trigger heading in the active catalog locale without raw `on:<event>` tokens. */
function formatEventTriggerLabel(
  eventName: string,
  catalog: (typeof studioMessages)['en'] | (typeof studioMessages)['zh']
): string {
  /** Catalog key for common part event names. */
  const key = EVENT_LABEL_KEY[eventName]
  const resolved = key !== undefined ? catalog[key] : eventName
  return `${catalog.eventTriggerPrefix} · ${resolved}`
}

/** Emits an updated event chain patch for `event`. */
function emitChain(
  event: string,
  chain: IChain | undefined,
  onPatch?: (patch: INodePatch) => void
): void {
  onPatch?.({ op: 'event-chain', event, chain, immediate: true })
}

export default definePart({
  examples: [{ item: {} }],
  library: 'studio',
  component: 'StudioEventChainRow',
  props: { item: 'object', locale: 'string', readOnly: 'boolean' },
  events: ['patch', 'text', 'editCode'],
  eventPayloads: { patch: 'studio-action', text: 'studio-action', editCode: 'studio-action' }
})

/** Fine-grained event chain editor card preserving `data-testid="chain-<event>"`. */
export function StudioEventChainRow(props: IEventChainRowProps) {
  const item = props.item
  if (!item) return null
  const readOnly = Boolean(props.readOnly)
  const catalog = studioMessages[normalizeUiLocale(props.locale)]
  const chain: IChain = item.chain ?? { steps: [] }
  const modifiers = chain.modifiers ?? []

  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      data-testid={`chain-${item.event}`}
      className="flex min-w-0 max-w-full flex-col gap-2.5 overflow-x-hidden rounded-lg border border-border bg-card p-2.5 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="truncate font-medium text-foreground">
          {formatEventTriggerLabel(item.event, catalog)}
        </span>
      </div>
      {modifiers.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          {modifiers.map((m, i) => (
            <ModifierChip
              key={`m-${i}`}
              event={item.event}
              chain={chain}
              mod={m}
              index={i}
              locale={props.locale}
              readOnly={readOnly}
              onPatch={props.onPatch}
            />
          ))}
        </div>
      ) : null}
      {chain.steps.length > 0 ? (
        <Select
          disabled={readOnly}
          onValueChange={(v) =>
            !readOnly &&
            emitChain(
              item.event,
              addChainModifier(chain, v as 'debounce' | 'throttle' | 'once'),
              props.onPatch
            )
          }
        >
          <SelectTrigger disabled={readOnly} size="default" className="h-8 w-36 text-xs">
            <SelectValue placeholder={catalog.addModifier} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="debounce" className="text-xs">
              {catalog.modifierDebounce}
            </SelectItem>
            <SelectItem value="throttle" className="text-xs">
              {catalog.modifierThrottle}
            </SelectItem>
            <SelectItem value="once" className="text-xs">
              {catalog.modifierOnce}
            </SelectItem>
          </SelectContent>
        </Select>
      ) : null}
      <StepList
        ctx={stepEditContext(
          {
            effects: item.effects,
            stores: item.stores,
            resources: item.resources,
            messageUnits: item.messageUnits,
            storeShapes: item.storeShapes,
            locale: props.locale,
            readOnly,
            onPatch: props.onPatch,
            onText: props.onText,
            onEditCode: props.onEditCode
          },
          item.event
        )}
        steps={chain.steps as readonly IStepRecord[]}
        basePath={['steps']}
        onChange={(steps) =>
          emitChain(item.event, { ...chain, steps: steps as unknown as IStep[] }, props.onPatch)
        }
      />
    </div>
  )
}
