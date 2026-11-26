/**
 * Preset generated file list and live content preview (`studio:preset-preview`). Displays every
 * generated file rendered from the 9 versioned blocks and triggers `/__part/presets` save/reload.
 */
import type { MouseEvent } from 'react'
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@migaia/part-plugin-shadcn/ui/card'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IPresetRenderedFile } from '../../types-ext.ts'

/** Props accepted by `StudioPresetPreview`. */
type IPresetPreviewProps = {
  readonly files?: readonly IPresetRenderedFile[]
  readonly activeFile?: string
  readonly status?: string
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
  library: 'studio',
  component: 'StudioPresetPreview',
  props: {
    files: 'array',
    activeFile: 'string',
    status: 'string'
  },
  events: ['selectFile', 'reload', 'save'],
  eventPayloads: { selectFile: 'studio-action', reload: 'studio-action', save: 'studio-action' }
})

/** Live rendered file tree and code preview pane for `/studio/presets`. */
export function StudioPresetPreview(props: IPresetPreviewProps) {
  /** Rendered preview files produced by all 9 preset blocks. */
  const files = props.files ?? []
  /** Currently selected preview file falling back to the first rendered file. */
  const current = files.find((f) => f.path === props.activeFile) ?? files[0]

  return (
    <Card
      {...(props.attrs as object)}
      style={props.style}
      data-testid="preset-file-preview"
      className="flex h-full min-h-0 flex-col gap-2 py-2.5"
    >
      <CardHeader className="flex flex-row items-center justify-between gap-2 px-3 py-0">
        <div className="flex items-center gap-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Generated Files Preview
          </CardTitle>
          <Badge variant="secondary" className="font-mono text-[10px]">
            {files.length} files
          </Badge>
        </div>
        <div className="flex items-center gap-1">
          <Button size="xs" variant="outline" onClick={() => props.onReload?.()}>
            Reload
          </Button>
          <Button size="xs" onClick={() => props.onSave?.()}>
            Save to Disk
          </Button>
        </div>
      </CardHeader>

      <CardContent className="flex min-h-0 flex-1 flex-col gap-2 px-3 py-0">
        {props.status ? (
          <p className="rounded bg-muted px-2 py-1 font-mono text-[10px] text-muted-foreground">
            {props.status}
          </p>
        ) : null}

        <div
          className="flex flex-wrap gap-1"
          data-testid="preset-file-list"
          onClick={(e) => handleFileListClick(e, props.onSelectFile)}
        >
          {files.map((file) => (
            <Button
              key={file.path}
              size="xs"
              variant={current?.path === file.path ? 'default' : 'outline'}
              data-preset-file={file.path}
              className="font-mono text-[10px]"
            >
              {file.path}
            </Button>
          ))}
        </div>

        {current ? (
          <div className="flex min-h-0 flex-1 flex-col gap-1">
            <div className="flex items-center justify-between text-[10px] text-muted-foreground">
              <span className="font-mono font-medium text-foreground">{current.path}</span>
              <Badge variant="outline" className="font-mono text-[9px]">
                block: {current.block}
              </Badge>
            </div>
            <pre
              data-testid="preset-file-content"
              className="max-h-[420px] flex-1 overflow-auto rounded-md border border-border bg-muted/50 p-2.5 font-mono text-[11px] leading-relaxed"
            >
              {current.content}
            </pre>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">No generated files to preview.</p>
        )}
      </CardContent>
    </Card>
  )
}
