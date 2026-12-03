/**
 * Preset generated file list and live content preview (`studio:preset-preview`). Displays every
 * generated file rendered from the 9 versioned blocks and triggers `/__part/presets` save/reload.
 */
import type { MouseEvent } from 'react'
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@migaia/part-plugin-shadcn/ui/card'
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import { studioMessages } from '../../studio-helpers/messages.ts'
import type { IPresetRenderedFile } from '../../studio-helpers/types-ext.ts'

/** Props accepted by `StudioPresetPreview`. */
type IPresetPreviewProps = {
  readonly files?: readonly IPresetRenderedFile[]
  readonly activeFile?: string
  readonly status?: string
  readonly locale?: string
  readonly onSelectFile?: (path: string) => void
  readonly onReload?: () => void
  readonly onSave?: () => void
} & IRootProps

/** Reads `data-preset-file` from the clicked tab button via 1-level event delegation. */
function handleFileListClick(
  event: MouseEvent<HTMLDivElement>,
  onSelectFile?: (path: string) => void
): void {
  if (!(event.target instanceof Element)) return
  /** Closest button carrying `data-preset-file`. */
  const target = event.target.closest('[data-preset-file]')
  /** Selected preview file path. */
  const path = target?.getAttribute('data-preset-file')
  if (path) onSelectFile?.(path)
}

export default definePart({
  examples: [{ files: [] }],
  library: 'studio',
  component: 'StudioPresetPreview',
  props: {
    files: 'array',
    activeFile: 'string',
    status: 'string',
    locale: 'string'
  },
  events: ['selectFile', 'reload', 'save'],
  eventPayloads: { selectFile: 'studio-action', reload: 'studio-action', save: 'studio-action' }
})

/** Live rendered file tree and code preview pane for `/studio/presets`. */
export function StudioPresetPreview(props: IPresetPreviewProps) {
  /** Localized catalog for the active UI locale. */
  const catalog = studioMessages[normalizeUiLocale(props.locale)]
  /** Rendered preview files produced by all 9 preset blocks. */
  const files = props.files ?? []
  /** Currently selected preview file falling back to the first rendered file. */
  const current = files.find((f) => f.path === props.activeFile) ?? files[0]

  return (
    <Card
      {...(props.attrs as object)}
      style={props.style}
      data-testid="preset-file-preview"
      className="flex h-full min-h-0 flex-col gap-3 py-3"
    >
      <CardHeader className="flex flex-row items-center justify-between gap-2 px-4 py-0">
        <div className="flex items-center gap-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {catalog.presetFilesTitle}
          </CardTitle>
          <Badge variant="secondary" className="font-mono text-[10px]">
            {`${files.length} ${catalog.presetFilesCountSuffix}`}
          </Badge>
        </div>
        <div className="flex items-center gap-2">
          <Button size="default" variant="outline" onClick={() => props.onReload?.()}>
            {catalog.presetReloadBtn}
          </Button>
          <Button size="default" onClick={() => props.onSave?.()}>
            {catalog.presetSaveDiskBtn}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="flex min-h-0 flex-1 flex-col gap-3 px-4 py-0">
        {props.status ? (
          <p className="rounded bg-muted px-2.5 py-1.5 font-mono text-[11px] text-muted-foreground">
            {props.status}
          </p>
        ) : null}

        <div
          className="flex flex-wrap gap-1.5"
          data-testid="preset-file-list"
          onClick={(e) => handleFileListClick(e, props.onSelectFile)}
        >
          {files.map((file) => (
            <Button
              key={file.path}
              size="sm"
              variant={current?.path === file.path ? 'secondary' : 'outline'}
              data-preset-file={file.path}
              className="font-mono text-[11px]"
            >
              {file.path}
            </Button>
          ))}
        </div>

        {current ? (
          <div className="flex min-h-0 flex-1 flex-col gap-1.5">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span className="font-mono font-medium text-foreground">{current.path}</span>
              <Badge variant="outline" className="font-mono text-[10px]">
                {`${catalog.presetBlockPrefix}: ${current.block || '-'}`}
              </Badge>
            </div>
            <pre
              data-testid="preset-file-content"
              className="max-h-[420px] flex-1 overflow-auto rounded-md border border-border bg-muted/50 p-3 font-mono text-[11px] leading-relaxed"
            >
              {current.content}
            </pre>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">{catalog.presetNoFiles}</p>
        )}
      </CardContent>
    </Card>
  )
}
