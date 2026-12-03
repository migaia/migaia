/**
 * Dataset editor (`studio:dataset-editor`) in the advanced section: the node's `data` layer as
 * `data-*` entries. A key and a value add or replace one entry; each listed entry can be removed.
 */
import { useState } from 'react'
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import { studioMessages } from '../../studio-helpers/messages.ts'

/** Payload of the `change` event: one entry set, or removed when `value` is `undefined`. */
export type IStudioDatasetDetail = {
  readonly op: 'data'
  readonly name: string
  readonly value: string | undefined
}

/** Props accepted by `StudioDatasetEditor`. */
export type IStudioDatasetEditorProps = {
  readonly nodeId?: string
  /** Current `data` layer of the selected node. */
  readonly entries?: Readonly<Record<string, unknown>>
  readonly locale?: 'en' | 'zh'
  readonly readOnly?: boolean
  readonly onChange?: (detail: IStudioDatasetDetail) => void
} & IRootProps

export default definePart({
  library: 'studio',
  component: 'StudioDatasetEditor',
  examples: [{ nodeId: 'main', entries: { panel: 'orders' } }],
  editor: {
    title: { zh: '数据属性', en: 'Data attributes' },
    description: { zh: '编辑节点的 data-* 属性', en: 'Edits the node data-* attributes' }
  },
  props: { nodeId: 'string', entries: 'object', locale: 'string', readOnly: 'boolean' },
  events: ['change'],
  eventPayloads: { change: 'studio-action' }
})

/** Key of a `data-*` entry: lowercase letters, digits and dashes, starting with a letter. */
const DATASET_KEY = /^[a-z][a-z0-9-]*$/

/**
 * Keys of `data-*` attributes something else writes on the element: the preview marks every node
 * with `data-node`, `data-part`, `data-address` and `data-preview-state` (the canvas finds and
 * selects nodes through them), and shadcn components style themselves through `data-slot`. A node
 * entry with one of these keys would replace that attribute.
 */
const RESERVED_DATASET_KEYS: ReadonlySet<string> = new Set([
  'node',
  'part',
  'address',
  'preview-state',
  'slot'
])

/** True when `key` may name a node `data-*` entry. */
export function isDatasetKeyAllowed(key: string): boolean {
  return DATASET_KEY.test(key) && !RESERVED_DATASET_KEYS.has(key)
}

/** Props of one listed entry. */
type IDatasetEntryRowProps = {
  readonly name: string
  readonly entry: unknown
  readonly removeLabel: string
  readonly readOnly: boolean
  readonly onChange?: (detail: IStudioDatasetDetail) => void
}

/** One listed `data-*` entry with its remove button. */
function DatasetEntryRow(props: IDatasetEntryRowProps) {
  return (
    <li className="flex items-center justify-between gap-2 text-[11px]">
      <code className="truncate font-mono">
        data-{props.name}="{String(props.entry)}"
      </code>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={props.readOnly}
        className="h-6 px-1.5 text-[10px]"
        onClick={() => props.onChange?.({ op: 'data', name: props.name, value: undefined })}
      >
        {props.removeLabel}
      </Button>
    </li>
  )
}

/** Data layer entries with an add row. */
export function StudioDatasetEditor(props: IStudioDatasetEditorProps) {
  /** Active UI locale. */
  const locale = normalizeUiLocale(props.locale)
  /** Localized studio messages. */
  const t = studioMessages[locale]
  /** Key typed in the add row. */
  const [key, setKey] = useState('')
  /** Value typed in the add row. */
  const [value, setValue] = useState('')
  if (!props.nodeId) return null
  /** True when the add row can be submitted. */
  const canAdd = props.readOnly !== true && isDatasetKeyAllowed(key.trim())
  return (
    <div {...(props.attrs as object)} style={props.style} className="flex min-w-0 flex-col gap-1.5">
      <span className="text-[11px] font-medium text-foreground">{t.datasetTitle}</span>
      <ul className="flex min-w-0 flex-col gap-1">
        {Object.entries(props.entries ?? {}).map(([name, entry]) => (
          <DatasetEntryRow
            key={name}
            name={name}
            entry={entry}
            removeLabel={t.datasetRemove}
            readOnly={props.readOnly === true}
            onChange={props.onChange}
          />
        ))}
      </ul>
      <div className="grid grid-cols-[1fr_1fr_auto] gap-1.5">
        <Input
          data-testid="dataset-key"
          aria-label={t.datasetKey}
          placeholder={t.datasetKey}
          value={key}
          disabled={props.readOnly === true}
          className="h-7 px-2 text-xs"
          onChange={(event) => setKey(event.target.value)}
        />
        <Input
          data-testid="dataset-value"
          aria-label={t.datasetValue}
          placeholder={t.datasetValue}
          value={value}
          disabled={props.readOnly === true}
          className="h-7 px-2 text-xs"
          onChange={(event) => setValue(event.target.value)}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!canAdd}
          data-testid="dataset-add"
          className="h-7 text-[11px]"
          onClick={() => {
            props.onChange?.({ op: 'data', name: key.trim(), value })
            setKey('')
            setValue('')
          }}
        >
          {t.datasetAdd}
        </Button>
      </div>
    </div>
  )
}
