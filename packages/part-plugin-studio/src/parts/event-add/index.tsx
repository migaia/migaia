/**
 * Event adder (`studio:event-add`) in the interactions section: a select over the events the node
 * can handle (the part's declared events and the standard DOM events, the context menu included)
 * that are not handled yet. Picking one adds an empty event chain for it.
 */
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import { studioMessages } from '../../studio-helpers/messages.ts'

/** Payload of the `add` event: the event to handle. */
export type IStudioEventAddDetail = {
  readonly event: string
}

/** Props accepted by `StudioEventAdd`. */
export type IStudioEventAddProps = {
  /** Events offered, in order; handled events are left out by the caller. */
  readonly events?: readonly string[]
  readonly locale?: 'en' | 'zh'
  readonly readOnly?: boolean
  readonly onAdd?: (detail: IStudioEventAddDetail) => void
} & IRootProps

export default definePart({
  library: 'studio',
  component: 'StudioEventAdd',
  examples: [{ events: ['click', 'contextmenu'] }],
  editor: {
    title: { zh: '添加事件', en: 'Add event' },
    description: {
      zh: '为选中节点添加一个事件处理链',
      en: 'Adds an event chain to the selected node'
    }
  },
  props: { events: 'array', locale: 'string', readOnly: 'boolean' },
  events: ['add'],
  eventPayloads: { add: 'studio-action' }
})

/** Localized label of an event: a known DOM event's name, else the event id itself. */
export function eventLabel(event: string, locale: 'en' | 'zh'): string {
  /** Message entry of a known event. */
  const known = (studioMessages[locale] as Readonly<Record<string, string>>)[`event_${event}`]
  return known === undefined ? event : `${known} · ${event}`
}

/** Select adding one event chain. */
export function StudioEventAdd(props: IStudioEventAddProps) {
  /** Active UI locale. */
  const locale = normalizeUiLocale(props.locale)
  /** Localized studio messages. */
  const t = studioMessages[locale]
  /** Events offered. */
  const events = props.events ?? []
  return (
    <div {...(props.attrs as object)} style={props.style} className="min-w-0">
      <Select
        value=""
        disabled={props.readOnly === true || events.length === 0}
        onValueChange={(event) => event !== '' && props.onAdd?.({ event })}
      >
        <SelectTrigger size="sm" data-testid="event-add" className="h-7 w-full text-xs">
          <SelectValue placeholder={t.eventAdd} />
        </SelectTrigger>
        <SelectContent>
          {events.map((event) => (
            <SelectItem key={event} value={event} className="text-xs">
              {eventLabel(event, locale)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
