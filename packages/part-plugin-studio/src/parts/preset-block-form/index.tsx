/**
 * Preset block editor form (`studio:preset-block-form`): renders one editable `PresetBlockCard` per
 * block across all 9 versioned blocks (`shadcn`, `tailwind`, `vite`, `tsconfig`, `oxc`,
 * `packageManager`, `packageJson`, `git`, `partConfig`).
 */
import { useEffect, useState } from 'react'
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import { studioMessages } from '../../studio-helpers/messages.ts'
import { PRESET_BLOCK_KEYS } from '../../studio-helpers/preset-ops.ts'
import type { IPresetSpec } from '../../studio-helpers/types-ext.ts'
import { PresetBlockCard } from './block-card.tsx'

/** Props accepted by `StudioPresetBlockForm`. */
type IPresetBlockFormProps = {
  readonly preset?: IPresetSpec
  readonly locale?: string
  readonly onChange?: (detail: { readonly preset: IPresetSpec; readonly save?: boolean }) => void
} & IRootProps

export default definePart({
  examples: [{ locale: 'en' }],
  library: 'studio',
  component: 'StudioPresetBlockForm',
  props: {
    preset: 'object',
    locale: 'string'
  },
  events: ['change'],
  eventPayloads: { change: 'studio-action' }
})

/** Form listing all 9 versioned preset blocks with per-block live editing and save trigger. */
export function StudioPresetBlockForm(props: IPresetBlockFormProps) {
  /** Active preset spec being edited. */
  const preset = props.preset
  /** Localized catalog for the active UI locale. */
  const catalog = studioMessages[normalizeUiLocale(props.locale)]
  /** Editable preset display name. */
  const [name, setName] = useState(preset?.name ?? '')

  useEffect(() => {
    setName(preset?.name ?? '')
  }, [preset?.id, preset?.name])

  if (!preset) return null

  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      data-testid="preset-block-form"
      className="flex flex-col gap-4"
    >
      <div className="flex items-end gap-3 rounded-md border border-border bg-card p-3">
        <label className="grid flex-1 gap-2">
          <span className="text-xs font-medium text-muted-foreground">
            {catalog.presetNameLabel}
          </span>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="product-admin"
            className="h-8 text-xs"
          />
        </label>
        <Badge variant="outline" className="h-8 px-2.5 font-mono text-[11px]">
          {preset.id}
        </Badge>
        <Button
          size="default"
          variant="outline"
          data-testid="btn-preset-save"
          onClick={() => props.onChange?.({ preset: { ...preset, name }, save: true })}
        >
          {catalog.presetSaveBtn}
        </Button>
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {PRESET_BLOCK_KEYS.map((key) => (
          <PresetBlockCard
            key={key}
            blockKey={key}
            block={preset.blocks?.[key]}
            preset={preset}
            presetName={name}
            locale={props.locale}
            onChange={props.onChange}
          />
        ))}
      </div>
    </div>
  )
}
