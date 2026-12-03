/** Single versioned preset block card (`PresetBlockCard`) used by `StudioPresetBlockForm`. */
import { useEffect, useId, useRef, useState } from 'react'
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@migaia/part-plugin-shadcn/ui/card'
import { Textarea } from '@migaia/part-plugin-shadcn/ui/textarea'
import { normalizeUiLocale } from '@migaia/part-host'
import { studioMessages } from '../../studio-helpers/messages.ts'
import { PRESET_BLOCK_META } from '../../studio-helpers/preset-ops.ts'
import { safeParseJson } from '../../runtime-entry.ts'
import type { IPresetBlock, IPresetBlockKey, IPresetSpec } from '../../studio-helpers/types-ext.ts'

/** Props accepted by `PresetBlockCard`. */
export type IPresetBlockCardProps = {
  readonly blockKey: IPresetBlockKey
  readonly block: IPresetBlock | undefined
  readonly preset: IPresetSpec
  readonly presetName: string
  readonly locale?: string
  readonly onChange?: (detail: { readonly preset: IPresetSpec; readonly save?: boolean }) => void
}

/** Editable form card for one of the 9 versioned blocks in an `IPresetSpec`. */
export function PresetBlockCard(props: IPresetBlockCardProps) {
  /** Localized catalog for the active UI locale. */
  const catalog = studioMessages[normalizeUiLocale(props.locale)]
  /** Static title, output file, and summary for this block. */
  const meta = PRESET_BLOCK_META[props.blockKey]
  /** Serialized JSON string of the incoming block prop. */
  const serialized = JSON.stringify(props.block ?? { version: '1.0.0' }, null, 2)
  /** Local editable JSON text for this block. */
  const [text, setText] = useState(serialized)
  /** Validation error displayed when edited JSON is invalid. */
  const [error, setError] = useState('')
  /** Unique error element id wired via `aria-describedby`. */
  const errorId = useId()
  /** Textarea ref focused on validation failure. */
  const inputRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    setText(serialized)
    setError('')
  }, [props.preset.id, serialized])

  return (
    <Card data-testid={`preset-block-${props.blockKey}`} className="gap-2 py-2.5">
      <CardHeader className="flex flex-row items-center justify-between px-3 py-0">
        <div className="flex items-center gap-2">
          <CardTitle className="text-xs font-semibold">{meta.title}</CardTitle>
          <Badge variant="outline" className="font-mono text-[10px]">
            {meta.outputFile}
          </Badge>
        </div>
        <Badge variant="secondary" className="font-mono text-[10px]">
          v{String(props.block?.version ?? '1.0.0')}
        </Badge>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 px-3 py-0">
        <p className="text-[11px] text-muted-foreground">{meta.summary}</p>
        <Textarea
          ref={inputRef}
          data-testid={`preset-block-input-${props.blockKey}`}
          value={text}
          rows={4}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(e) => {
            setText(e.target.value)
            if (error) setError('')
          }}
          className={`font-mono text-[11px] leading-snug ${error ? 'border-destructive focus-visible:ring-destructive/25' : ''}`}
        />
        {error ? (
          <p id={errorId} className="font-mono text-[11px] text-destructive">
            {error}
          </p>
        ) : null}
        <div className="flex items-center justify-end gap-2">
          <Button
            size="default"
            variant="outline"
            className="rounded-[6px]"
            onClick={() => {
              const parsed = safeParseJson(text)
              if (
                !parsed.ok ||
                typeof parsed.value !== 'object' ||
                parsed.value === null ||
                Array.isArray(parsed.value)
              ) {
                setError(parsed.ok ? catalog.presetBlockMustBeObject : parsed.error)
                inputRef.current?.focus()
                return
              }
              setError('')
              const nextPreset: IPresetSpec = {
                ...props.preset,
                name: props.presetName,
                blocks: { ...props.preset.blocks, [props.blockKey]: parsed.value as IPresetBlock }
              }
              props.onChange?.({ preset: nextPreset, save: false })
            }}
          >
            {`${catalog.presetApplyPrefix} ${props.blockKey}`}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
