/**
 * Advanced inspector utilities (`studio:advanced-tools`): named slot assignment & fragment save,
 * model-driven form / table column generators, and VS Code deep link. Rendered inside
 * `inspector-section-advanced`.
 */
import { useState } from 'react'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import { buildVscodeFileUrl } from '../../studio-helpers/expressive-ops.ts'
import { studioMessages } from '../../studio-helpers/messages.ts'

/** Named slot presets for container/overlay insertion. */
const SLOT_NAMES = ['default', 'header', 'footer', 'trigger', 'content'] as const

/** Props accepted by `StudioAdvancedTools`. */
export type IStudioAdvancedToolsProps = {
  readonly nodeId?: string
  readonly locale?: 'en' | 'zh'
  readonly readOnly?: boolean
  readonly folderPath?: string
  readonly unitPath?: string
  readonly modelIds?: readonly string[]
  readonly onGenerateForm?: (detail: { readonly modelId: string }) => void
  readonly onMapColumns?: (detail: { readonly modelId: string }) => void
  readonly onSaveFragment?: (detail: { readonly nodeId: string; readonly slot: string }) => void
} & IRootProps

export default definePart({
  library: 'studio',
  component: 'StudioAdvancedTools',
  examples: [{ nodeId: 'toolbar', modelIds: [] }],
  props: {
    nodeId: 'string',
    locale: 'string',
    readOnly: 'boolean',
    folderPath: 'string',
    unitPath: 'string',
    modelIds: 'array'
  },
  events: ['generateForm', 'mapColumns', 'saveFragment'],
  eventPayloads: {
    generateForm: 'studio-action',
    mapColumns: 'studio-action',
    saveFragment: 'studio-action'
  }
})

/** Slots, fragment save, model generators, and VS Code link inside the Advanced section. */
export function StudioAdvancedTools(props: IStudioAdvancedToolsProps) {
  const [slot, setSlot] = useState('default')
  const [selectedModel, setSelectedModel] = useState(props.modelIds?.[0] ?? '')
  if (!props.nodeId) return null

  const locale = normalizeUiLocale(props.locale)
  const t = studioMessages[locale]
  const readOnly = Boolean(props.readOnly)
  const effectiveModel = selectedModel || props.modelIds?.[0] || ''
  const vscodeUrl = buildVscodeFileUrl(props.folderPath, props.unitPath ?? '')
  const slotLabels: Readonly<Record<(typeof SLOT_NAMES)[number], string>> = {
    default: t.slotDefault,
    header: t.slotHeader,
    footer: t.slotFooter,
    trigger: t.slotTrigger,
    content: t.slotContent
  }

  return (
    <div {...(props.attrs as object)} style={props.style} className="flex min-w-0 flex-col gap-2">
      <div data-testid="inspector-slots-section" className="flex flex-col gap-1.5">
        <span className="font-medium text-foreground">{t.sectionSlots}</span>
        <div className="flex items-center gap-1.5">
          <Select disabled={readOnly} value={slot} onValueChange={setSlot}>
            <SelectTrigger
              disabled={readOnly}
              size="sm"
              aria-label={t.ariaNamedSlot}
              className="h-7 min-w-0 flex-1 text-xs"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SLOT_NAMES.map((s) => (
                <SelectItem key={s} value={s}>
                  {slotLabels[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={readOnly}
            className="h-7 px-2 text-xs"
            onClick={() => !readOnly && props.onSaveFragment?.({ nodeId: props.nodeId!, slot })}
          >
            {t.saveFragment}
          </Button>
        </div>
      </div>

      {props.modelIds && props.modelIds.length > 0 ? (
        <div className="flex flex-col gap-1.5 border-t border-border/70 pt-2">
          <span className="font-medium text-foreground">{t.modelGenerators}</span>
          <div className="flex gap-1.5">
            <Select disabled={readOnly} value={effectiveModel} onValueChange={setSelectedModel}>
              <SelectTrigger
                disabled={readOnly}
                size="sm"
                aria-label={t.ariaTargetModel}
                className="h-7 min-w-0 flex-1 text-xs"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {props.modelIds.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={readOnly}
              className="h-7 px-2 text-xs"
              onClick={() =>
                !readOnly && effectiveModel && props.onGenerateForm?.({ modelId: effectiveModel })
              }
            >
              {t.generateForm}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={readOnly}
              className="h-7 px-2 text-xs"
              onClick={() =>
                !readOnly && effectiveModel && props.onMapColumns?.({ modelId: effectiveModel })
              }
            >
              {t.mapColumns}
            </Button>
          </div>
        </div>
      ) : null}

      {vscodeUrl ? (
        <div className="border-t border-border/70 pt-2">
          <Button asChild size="sm" variant="outline" className="h-7 w-full text-xs">
            <a href={vscodeUrl} data-testid="editor-open-vscode-link">
              {t.openInVscode}
            </a>
          </Button>
        </div>
      ) : null}
    </div>
  )
}
