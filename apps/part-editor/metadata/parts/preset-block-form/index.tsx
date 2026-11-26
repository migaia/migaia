/**
 * Preset block editor form (`studio:preset-block-form`): renders one editable `PresetBlockCard` per
 * block across all 9 versioned blocks (`shadcn`, `tailwind`, `vite`, `tsconfig`, `oxc`,
 * `packageManager`, `packageJson`, `git`, `partConfig`).
 */
import { useEffect, useState } from 'react'
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import { definePart, type IRootProps } from '@migaia/part-host'
import { PRESET_BLOCK_KEYS } from '../../helpers/preset-ops.ts'
import type { IPresetSpec } from '../../types-ext.ts'
import { PresetBlockCard } from './block-card.tsx'

/** Props accepted by `StudioPresetBlockForm`. */
type IPresetBlockFormProps = {
  readonly preset?: IPresetSpec
  readonly onChange?: (detail: { readonly preset: IPresetSpec; readonly save?: boolean }) => void
} & IRootProps

export default definePart({
  library: 'studio',
  component: 'StudioPresetBlockForm',
  props: {
    preset: 'object'
  },
  events: ['change'],
  eventPayloads: { change: 'studio-action' }
})

/** Form listing all 9 versioned preset blocks with per-block live editing and save trigger. */
export function StudioPresetBlockForm(props: IPresetBlockFormProps) {
  /** Active preset spec being edited. */
  const preset = props.preset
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
      className="flex flex-col gap-3"
    >
      <div className="flex items-center gap-2 rounded-md border border-border bg-card p-2.5">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Preset name"
          className="h-7 flex-1 text-xs"
        />
        <Badge variant="outline" className="font-mono text-[10px]">
          {preset.id}
        </Badge>
        <Button
          size="xs"
          data-testid="btn-preset-save"
          onClick={() => props.onChange?.({ preset: { ...preset, name }, save: true })}
        >
          Save Preset
        </Button>
      </div>
      <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-2">
        {PRESET_BLOCK_KEYS.map((key) => (
          <PresetBlockCard
            key={key}
            blockKey={key}
            block={preset.blocks?.[key]}
            preset={preset}
            presetName={name}
            onChange={props.onChange}
          />
        ))}
      </div>
    </div>
  )
}
