/**
 * Single inspector event chain row (`studio:event-chain-row`, `data-testid="chain-<event>"`): edits
 * modifiers (`ModifierChip`) and ordered steps (`StudioEventStepRow`).
 */
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import { addChainModifier, appendChainStep } from '../../runtime-entry.ts'
import { studioMessages } from '../../studio-helpers/messages.ts'
import type { IChain, IEventChainRow, INodePatch, IUnit } from '../../studio-helpers/types.ts'
import { StudioEventStepRow } from '../event-step-row/index.tsx'
import { ModifierChip } from './modifier-chip.tsx'

/** Props accepted by `StudioEventChainRow`. */
type IEventChainRowProps = {
  readonly item?: IEventChainRow
  readonly locale?: 'en' | 'zh'
  readonly readOnly?: boolean
  readonly onPatch?: (patch: INodePatch) => void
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

/** Builds flat `store.field` select options across all project stores in O(S*F). */
function storeFieldOptions(
  stores: readonly IUnit[],
  shapes: Readonly<Record<string, readonly string[]>>
): string[] {
  const out: string[] = []
  for (const st of stores) {
    for (const field of shapes[st.id] ?? []) out.push(`${st.id}.${field}`)
  }
  return out
}

export default definePart({
  examples: [{ item: {} }],
  library: 'studio',
  component: 'StudioEventChainRow',
  props: { item: 'object', locale: 'string', readOnly: 'boolean' },
  events: ['patch'],
  eventPayloads: { patch: 'studio-action' }
})

/** Fine-grained event chain editor card preserving `data-testid="chain-<event>"`. */
export function StudioEventChainRow(props: IEventChainRowProps) {
  const item = props.item
  if (!item) return null
  const readOnly = Boolean(props.readOnly)
  const catalog = studioMessages[normalizeUiLocale(props.locale)]
  const chain: IChain = item.chain ?? { steps: [] }
  const modifiers = chain.modifiers ?? []
  const fieldOptions = storeFieldOptions(item.stores, item.storeShapes)
  const firstEffect = item.effects[0]?.id
  const firstField = fieldOptions[0]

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
        <div className="flex flex-wrap gap-1">
          <Button
            variant="outline"
            size="sm"
            className="h-7 px-2 text-[11px]"
            disabled={readOnly || !firstEffect}
            onClick={() =>
              !readOnly &&
              firstEffect &&
              emitChain(item.event, appendChainStep(chain, { effect: firstEffect }), props.onPatch)
            }
          >
            {catalog.addEffect}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-7 px-2 text-[11px]"
            disabled={readOnly || !firstField}
            onClick={() => {
              if (readOnly || !firstField) return
              const [store, select] = firstField.split('.')
              emitChain(
                item.event,
                appendChainStep(chain, { set: { store, select }, value: { $event: true } }),
                props.onPatch
              )
            }}
          >
            {catalog.addSet}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-7 px-2 text-[11px]"
            disabled={readOnly}
            onClick={() =>
              !readOnly &&
              emitChain(
                item.event,
                appendChainStep(chain, { navigate: '/' } as unknown as Parameters<
                  typeof appendChainStep
                >[1]),
                props.onPatch
              )
            }
          >
            {catalog.addNavigate}
          </Button>
        </div>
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
      <div className="grid gap-1.5">
        {chain.steps.map((step, i) => (
          <div key={`s-${i}`} className="relative grid grid-cols-[12px_1fr] items-center gap-3">
            <span className="h-3 w-3 rounded-full border border-primary bg-sidebar" />
            <StudioEventStepRow
              event={item.event}
              chain={chain}
              step={step}
              index={i}
              effects={item.effects}
              fieldOptions={fieldOptions}
              locale={props.locale}
              readOnly={readOnly}
              onPatch={props.onPatch}
            />
          </div>
        ))}
      </div>
    </div>
  )
}
