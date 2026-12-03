/**
 * Fragment editor (`studio:fragment-editor`, `data-testid="fragment-editor"`): the open fragment's
 * parameters (`fragment-params`, one `[data-param]` row each with a remove button) and a select
 * that promotes one of the root part's props to a parameter (`fragment-param-add`). Every change
 * emits the fragment's whole `props` map, or null once no parameter is left.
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
import {
  fragmentParamsRecord,
  fragmentParamsWith,
  fragmentParamsWithout,
  type IFragmentParam
} from '../../studio-helpers/fragments.ts'
import { studioMessages } from '../../studio-helpers/messages.ts'

/** Payload of the `change` event: the fragment's next `props` map, null to delete it. */
export type IStudioFragmentParamsChange = {
  readonly props: Readonly<Record<string, string>> | null
}

/** Props accepted by `StudioFragmentEditor`. */
export type IStudioFragmentEditorProps = {
  readonly fragmentId?: string
  /** Localized title of the fragment. */
  readonly label?: string
  /** Current parameters, in declaration order. */
  readonly params?: readonly IFragmentParam[]
  /** Root part props that can still become parameters. */
  readonly candidates?: readonly IFragmentParam[]
  readonly locale?: string
  readonly readOnly?: boolean
  readonly onChange?: (detail: IStudioFragmentParamsChange) => void
} & IRootProps

export default definePart({
  library: 'studio',
  component: 'StudioFragmentEditor',
  examples: [{ fragmentId: 'order-actions', label: 'Order actions', params: [], candidates: [] }],
  editor: {
    title: { zh: '片段编辑器', en: 'Fragment editor' },
    description: {
      zh: '编辑片段的参数：把根节点的属性提升为参数',
      en: "Edits a fragment's parameters, promoted from its root's props"
    }
  },
  props: {
    fragmentId: 'string',
    label: 'string',
    params: 'array',
    candidates: 'array',
    locale: 'string',
    readOnly: 'boolean'
  },
  events: ['change'],
  eventPayloads: { change: 'studio-action' }
})

/** Parameter list and the add select of one fragment. */
export function StudioFragmentEditor(props: IStudioFragmentEditorProps) {
  /** Localized studio messages. */
  const t = studioMessages[normalizeUiLocale(props.locale)]
  /** Current parameters. */
  const params = props.params ?? []
  /** Promotable props. */
  const candidates = props.candidates ?? []
  /** Current `props` map of the fragment. */
  const record = fragmentParamsRecord(params)
  /** Type of each promotable prop, by name. */
  const candidateTypes = new Map(candidates.map((c) => [c.name, c.type]))
  return (
    <section
      {...(props.attrs as object)}
      style={props.style}
      data-testid="fragment-editor"
      data-fragment={props.fragmentId}
      className="flex min-w-0 flex-col gap-2"
    >
      <header className="flex min-w-0 items-baseline gap-2">
        <span className="text-xs font-medium">{t.fragmentEditorTitle}</span>
        <span className="min-w-0 flex-1 truncate text-xs">{props.label ?? ''}</span>
        <code className="shrink-0 text-[10px] text-muted-foreground">{props.fragmentId ?? ''}</code>
      </header>
      <span className="text-[11px] font-medium text-muted-foreground">{t.fragmentParamsTitle}</span>
      <ul data-testid="fragment-params" className="flex min-w-0 flex-col gap-1">
        {params.length === 0 ? (
          <li className="text-[11px] text-muted-foreground">{t.fragmentParamsEmpty}</li>
        ) : (
          params.map((param) => (
            <li
              key={param.name}
              data-param={param.name}
              className="flex items-center gap-2 rounded border border-border px-2 py-1"
            >
              <code className="min-w-0 flex-1 truncate text-[11px]">{param.name}</code>
              <span className="text-[10px] text-muted-foreground">{param.type}</span>
              <Button
                type="button"
                size="xs"
                variant="ghost"
                data-testid="fragment-param-remove"
                disabled={Boolean(props.readOnly)}
                aria-label={t.fragmentParamRemove.replace('{name}', param.name)}
                onClick={() =>
                  props.onChange?.({ props: fragmentParamsWithout(record, param.name) })
                }
              >
                ×
              </Button>
            </li>
          ))
        )}
      </ul>
      <Select
        value=""
        disabled={Boolean(props.readOnly) || candidates.length === 0}
        onValueChange={(name) =>
          props.onChange?.({
            props: fragmentParamsWith(record, name, candidateTypes.get(name) ?? 'any')
          })
        }
      >
        <SelectTrigger size="sm" data-testid="fragment-param-add" className="h-7 text-[11px]">
          <SelectValue placeholder={t.fragmentParamAdd} />
        </SelectTrigger>
        <SelectContent>
          {candidates.map((c) => (
            <SelectItem key={c.name} value={c.name} className="text-xs">
              {c.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </section>
  )
}
