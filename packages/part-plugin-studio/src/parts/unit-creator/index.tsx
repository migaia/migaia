/** Universal `defineXXX` metadata unit creator (`studio:unit-creator`) in the Editor `Data` tab. */
import { useState } from 'react'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import { buildDefineTemplate, definePart, type IRootProps } from '@migaia/part-host'

/** All 13 `defineXXX` metadata unit kinds supported by `POST /__part/unit`. */
const UNIT_KINDS = [
  'model',
  'store',
  'derive',
  'context',
  'resource',
  'effect',
  'hook',
  'helper',
  'theme',
  'layout',
  'errors',
  'messages',
  'part'
] as const

type IUnitCreatorProps = {
  readonly idPlaceholder?: string
  readonly createLabel?: string
  readonly readOnly?: boolean
  readonly onCreateUnit?: (detail: {
    readonly kind: string
    readonly id: string
    readonly source: string
  }) => void
} & IRootProps

export default definePart({
  examples: [{ idPlaceholder: 'my-unit', createLabel: 'Create' }],
  library: 'studio',
  component: 'StudioUnitCreator',
  props: { idPlaceholder: 'string', createLabel: 'string', readOnly: 'boolean' },
  events: ['createUnit'],
  eventPayloads: { createUnit: 'studio-action' }
})

/** Compact creator form for any `defineXXX` unit kind with pre-filled editable template. */
export function StudioUnitCreator(props: IUnitCreatorProps) {
  const [kind, setKind] = useState<string>('model')
  const [unitId, setUnitId] = useState<string>('')
  const [source, setSource] = useState<string>(() => buildDefineTemplate('model', 'new-model'))

  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      data-testid="editor-create-unit-form"
      className="flex w-full min-w-0 flex-col gap-2 rounded-lg border border-border bg-card p-3 text-xs"
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <Select
          value={kind}
          onValueChange={(nextKind) => {
            setKind(nextKind)
            setSource(
              buildDefineTemplate(
                nextKind as (typeof UNIT_KINDS)[number],
                unitId.trim() || `new-${nextKind}`
              )
            )
          }}
        >
          <SelectTrigger
            size="sm"
            data-testid="create-unit-kind"
            className="h-8 w-28 shrink-0 font-mono text-xs"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {UNIT_KINDS.map((k) => (
              <SelectItem key={k} value={k} className="font-mono text-xs">
                {k}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          data-testid="create-unit-id"
          aria-label={props.idPlaceholder ?? 'Unit ID'}
          value={unitId}
          placeholder={props.idPlaceholder ?? 'unit-slug'}
          onChange={(e) => {
            const v = e.target.value
            setUnitId(v)
            setSource(
              buildDefineTemplate(kind as (typeof UNIT_KINDS)[number], v.trim() || `new-${kind}`)
            )
          }}
          className="h-8 min-w-0 flex-1 font-mono text-xs"
        />
      </div>
      <textarea
        data-testid="create-unit-source"
        aria-label="Unit source"
        value={source}
        onChange={(e) => setSource(e.target.value)}
        rows={4}
        className="w-full min-w-0 rounded border border-border bg-background p-2 font-mono text-[11px] text-foreground"
      />
      <Button
        type="button"
        size="sm"
        variant="outline"
        data-testid="create-unit-submit"
        disabled={Boolean(props.readOnly) || unitId.trim() === ''}
        title={
          props.readOnly ? 'Read-only demo project — copy to your workspace to edit' : undefined
        }
        onClick={() => {
          const clean = unitId.trim()
          if (!clean) return
          props.onCreateUnit?.({ kind, id: clean, source })
          setUnitId('')
        }}
      >
        {props.createLabel ?? 'Create Unit'}
      </Button>
    </div>
  )
}
