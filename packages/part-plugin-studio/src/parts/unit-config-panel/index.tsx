/**
 * Universal unit config editor (`studio:unit-config-panel`): selects any unit kind (`store`,
 * `derive`, `resource`, `effect`, `errors`, `context`, `model`, `hook`, `layout`) and edits its
 * config literal, saving via `/__part/edit` (`set-unit-config`).
 */
import { useEffect, useState } from 'react'
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import { Textarea } from '@migaia/part-plugin-shadcn/ui/textarea'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IUnit } from '../../studio-helpers/types.ts'
import type { IUnitConfigSaveDetail, IUnitKindEditable } from '../../studio-helpers/types-ext.ts'
import {
  EDITABLE_UNIT_KINDS,
  formatUnitConfig,
  parseUnitConfigText,
  unitsOfKind
} from './helpers.ts'

/** Props accepted by `StudioUnitConfigPanel`. */
type IUnitConfigPanelProps = {
  readonly units?: readonly IUnit[]
  readonly status?: string
  readonly locale?: string
  readonly readOnly?: boolean
  readonly onSave?: (detail: IUnitConfigSaveDetail) => void
  readonly onOpen?: (path: string) => void
} & IRootProps

export default definePart({
  examples: [{ units: [], status: 'Ready', locale: 'en' }],
  library: 'studio',
  component: 'StudioUnitConfigPanel',
  props: {
    units: 'array',
    status: 'string',
    locale: 'string',
    readOnly: 'boolean'
  },
  events: ['save', 'open'],
  eventPayloads: { save: 'studio-action', open: 'studio-action' }
})

/** Multi-kind unit configuration editor saving through `/__part/edit`. */
export function StudioUnitConfigPanel(props: IUnitConfigPanelProps) {
  /** Whether Chinese UI labels are active. */
  const zh = props.locale !== 'en'
  /** All scanned units of the active target project. */
  const allUnits = props.units ?? []
  /** Currently selected unit kind filter. */
  const [kind, setKind] = useState<IUnitKindEditable>('store')
  /** Units matching the selected `kind`. */
  const matching = unitsOfKind(allUnits, kind)
  /** Currently selected unit id within `matching`. */
  const [unitId, setUnitId] = useState<string>('')
  /** Active unit entry resolved from `unitId` or the first match. */
  const activeUnit = matching.find((u) => u.id === unitId) ?? matching[0]
  /** Editable JSON config text for `activeUnit`. */
  const [configText, setConfigText] = useState<string>(() => formatUnitConfig(activeUnit))
  /** Local JSON validation error, if any. */
  const [parseError, setParseError] = useState('')

  useEffect(() => {
    setUnitId(activeUnit?.id ?? '')
    setConfigText(formatUnitConfig(activeUnit))
    setParseError('')
  }, [kind, activeUnit?.id, activeUnit?.path])

  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      data-testid="unit-config-panel"
      className="flex flex-col gap-2 rounded-md border border-border bg-card p-2 text-xs"
    >
      <div className="flex items-center gap-1.5">
        <Select value={kind} onValueChange={(next) => setKind(next as IUnitKindEditable)}>
          <SelectTrigger
            size="sm"
            data-testid="unit-kind-select"
            className="h-7 w-28 font-mono text-[11px]"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {EDITABLE_UNIT_KINDS.map((k) => (
              <SelectItem key={k} value={k} className="font-mono text-xs">
                {k}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={activeUnit?.id ?? ''}
          onValueChange={(next) => setUnitId(next)}
          disabled={matching.length === 0}
        >
          <SelectTrigger
            size="sm"
            data-testid="unit-id-select"
            className="h-7 flex-1 font-mono text-[11px]"
          >
            <SelectValue placeholder={`No ${kind} units`} />
          </SelectTrigger>
          <SelectContent>
            {matching.map((u) => (
              <SelectItem key={u.id} value={u.id} className="font-mono text-xs">
                {u.id}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {activeUnit ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-1">
            <Badge variant="outline" className="font-mono text-[10px]">
              {activeUnit.path}
            </Badge>
            <Button size="sm" variant="ghost" onClick={() => props.onOpen?.(activeUnit.path)}>
              {zh ? '打开' : 'Open'}
            </Button>
          </div>
          <Textarea
            data-testid="unit-config-editor"
            value={configText}
            onChange={(e) => setConfigText(e.target.value)}
            rows={7}
            className="font-mono text-[11px] leading-snug"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-mono text-[10px] text-muted-foreground">
              {parseError || props.status || `${kind}:${activeUnit.id}`}
            </span>
            <Button
              size="default"
              variant="outline"
              disabled={Boolean(props.readOnly)}
              title={
                props.readOnly
                  ? zh
                    ? '只读示例项目 — 复制到自己的工作空间后可编辑'
                    : 'Read-only demo project — copy to your workspace to edit'
                  : undefined
              }
              data-testid="unit-config-save"
              onClick={() => {
                const parsed = parseUnitConfigText(configText)
                if (!parsed.ok) {
                  setParseError(parsed.error)
                  return
                }
                setParseError('')
                props.onSave?.({ kind, id: activeUnit.id, config: parsed.config })
              }}
            >
              {zh ? '保存配置' : 'Save Config'}
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-[11px] text-muted-foreground">
          {zh ? `当前项目暂无 ${kind} 单元。` : `No \`${kind}\` units in this project.`}
        </p>
      )}
    </div>
  )
}
