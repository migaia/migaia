/**
 * Parameters of a selected fragment instance (`studio:fragment-params`) in the Content section: a
 * text parameter is edited in zh and en side by side (`fragment-param-<name>-zh` / `-en`), any
 * other in one field (`fragment-param-<name>`). Leaving a field emits the instance value: a text as
 * its zh and en pair, written as a message; any other value for `set-prop`.
 */
import { useState, type ReactElement } from 'react'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import {
  FRAGMENT_TEXT_PARAM,
  paramValueOf,
  type IFragmentParamRow
} from '../../studio-helpers/fragments.ts'
import { studioMessages } from '../../studio-helpers/messages.ts'

/**
 * Payload of the `set` event: the parameter and its instance value, or its zh and en texts for a
 * text parameter; neither removes the instance value.
 */
export type IStudioFragmentParamSet = {
  readonly name: string
  readonly value?: unknown
  readonly text?: { readonly zh: string; readonly en: string }
}

/** `set` payload of a text parameter: both texts, or a removal when both are blank. */
function textParamSet(name: string, zh: string, en: string): IStudioFragmentParamSet {
  return zh.trim() === '' && en.trim() === '' ? { name } : { name, text: { zh, en } }
}

/** Props accepted by `StudioFragmentParams`. */
export type IStudioFragmentParamsProps = {
  readonly params?: readonly IFragmentParamRow[]
  readonly locale?: string
  readonly readOnly?: boolean
  readonly onSet?: (detail: IStudioFragmentParamSet) => void
} & IRootProps

export default definePart({
  library: 'studio',
  component: 'StudioFragmentParams',
  examples: [{ params: [] }],
  editor: {
    title: { zh: '片段参数', en: 'Fragment parameters' },
    description: {
      zh: '设置选中片段实例的参数',
      en: 'Sets the parameters of the selected fragment instance'
    }
  },
  props: {
    params: 'array',
    locale: 'string',
    readOnly: 'boolean'
  },
  events: ['set'],
  eventPayloads: { set: 'studio-action' }
})

/** Props of one parameter field. */
type IParamFieldProps = {
  readonly row: IFragmentParamRow
  readonly labels: { readonly zh: string; readonly en: string }
  readonly readOnly: boolean
  readonly onSet?: (detail: IStudioFragmentParamSet) => void
}

/**
 * Text parameter: zh and en side by side. Focus leaving the pair emits both texts once, so moving
 * from zh to en does not write a half-filled value.
 */
function TextParamField(props: IParamFieldProps): ReactElement {
  const [zh, setZh] = useState(props.row.zh)
  const [en, setEn] = useState(props.row.en)
  /** Test id prefix of the field. */
  const testId = `fragment-param-${props.row.name}`
  return (
    <div
      className="grid grid-cols-2 gap-1"
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
        if (zh === props.row.zh && en === props.row.en) return
        props.onSet?.(textParamSet(props.row.name, zh, en))
      }}
    >
      <Input
        data-testid={`${testId}-zh`}
        aria-label={`${props.row.name} · ${props.labels.zh}`}
        value={zh}
        readOnly={props.readOnly}
        className="h-7 text-xs"
        onChange={(e) => setZh(e.currentTarget.value)}
      />
      <Input
        data-testid={`${testId}-en`}
        aria-label={`${props.row.name} · ${props.labels.en}`}
        value={en}
        readOnly={props.readOnly}
        className="h-7 text-xs"
        onChange={(e) => setEn(e.currentTarget.value)}
      />
    </div>
  )
}

/** Any other parameter: one field, parsed by the parameter type when left. */
function ValueParamField(props: IParamFieldProps): ReactElement {
  const [text, setText] = useState(props.row.value)
  return (
    <Input
      data-testid={`fragment-param-${props.row.name}`}
      aria-label={props.row.name}
      value={text}
      readOnly={props.readOnly}
      className="h-7 font-mono text-xs"
      onChange={(e) => setText(e.currentTarget.value)}
      onBlur={() => {
        if (text !== props.row.value)
          props.onSet?.({ name: props.row.name, value: paramValueOf(props.row.type, text) })
      }}
    />
  )
}

/** Parameter fields of one fragment instance. */
export function StudioFragmentParams(props: IStudioFragmentParamsProps) {
  /** Localized studio messages. */
  const t = studioMessages[normalizeUiLocale(props.locale)]
  /** Locale names shown on the text fields. */
  const labels = { zh: t.fragmentNameZh, en: t.fragmentNameEn }
  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      data-testid="fragment-params-fields"
      className="flex min-w-0 flex-col gap-2"
    >
      {(props.params ?? []).map((row) => (
        <div key={`${row.name}:${row.zh}:${row.en}:${row.value}`} className="flex flex-col gap-1">
          <span className="text-[11px] font-medium text-muted-foreground">{row.name}</span>
          {row.type === FRAGMENT_TEXT_PARAM ? (
            <TextParamField
              row={row}
              labels={labels}
              readOnly={Boolean(props.readOnly)}
              onSet={props.onSet}
            />
          ) : (
            <ValueParamField
              row={row}
              labels={labels}
              readOnly={Boolean(props.readOnly)}
              onSet={props.onSet}
            />
          )}
        </div>
      ))}
    </div>
  )
}
