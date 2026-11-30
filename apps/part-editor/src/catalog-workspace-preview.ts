/**
 * Generates the single-preview-runtime entry (`_preview_entry.tsx` + `_preview_parts.tsx`) inside a
 * workspace's `outDir`. Normal `/__preview/` loads `<App />`; `/__preview/?part-preview=<id>`
 * mounts ONLY that single part with its declared `editor.examples[0]` inside the project's real
 * theme and a React ErrorBoundary — never rendering the full project page.
 */
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { IProject } from '@migaia/part-host'
import { PREVIEW_PREFIX } from './text.ts'

/** Writes `_preview_parts.tsx` and `_preview_entry.tsx` into `outDir` and returns the entry path. */
export function writePreviewRuntimeEntries(project: IProject, outDir: string): string {
  const imports: string[] = [
    `import { Component, type ComponentType, type ReactNode } from 'react'`,
    `import { TooltipProvider } from '@migaia/part-plugin-shadcn/ui/tooltip'`
  ]
  const entries: string[] = []
  let idx = 0

  for (const u of project.units.values()) {
    if (u.kind !== 'part') continue
    if (u.id.startsWith('shadcn:tianshu-') || u.id.startsWith('studio:')) continue
    const cfg = u.config as {
      readonly component?: string
      readonly role?: string
      readonly container?: boolean
      readonly editor?: { readonly examples?: readonly Record<string, unknown>[] }
      readonly examples?: readonly Record<string, unknown>[]
    }
    if (cfg.role === 'cell') continue
    const compName =
      typeof cfg.component === 'string' && cfg.component.length > 0 ? cfg.component : ''
    if (!compName || !existsSync(u.file)) continue
    const alias = `PartComp_${idx}`
    idx += 1
    const exampleProps = cfg.editor?.examples?.[0] ?? cfg.examples?.[0] ?? {}
    imports.push(`import { ${compName} as ${alias} } from ${JSON.stringify(u.file)}`)
    entries.push(
      `  ${JSON.stringify(u.id)}: { Component: ${alias} as ComponentType<Record<string, unknown>>, example: ${JSON.stringify(exampleProps)}, isContainer: ${cfg.container === true ? 'true' : 'false'} }`
    )
  }

  const partsModule = [
    ...imports,
    '',
    'type IPreviewSpec = {',
    '  readonly Component: ComponentType<Record<string, unknown>>',
    '  readonly example: Readonly<Record<string, unknown>>',
    '  readonly isContainer: boolean',
    '}',
    '',
    'const PREVIEW_PARTS: Readonly<Record<string, IPreviewSpec>> = {',
    entries.join(',\n'),
    '}',
    '',
    'class SinglePartBoundary extends Component<{ readonly partId: string; readonly children: ReactNode }, { readonly error: string | null }> {',
    '  override state = { error: null as string | null }',
    '  static getDerivedStateFromError(err: unknown) {',
    '    return { error: err instanceof Error ? err.message : String(err) }',
    '  }',
    '  override render() {',
    '    if (this.state.error !== null) {',
    '      return (',
    '        <div data-testid="single-part-preview-error" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-center text-xs text-destructive">',
    '          {this.state.error}',
    '        </div>',
    '      )',
    '    }',
    '    return this.props.children',
    '  }',
    '}',
    '',
    'export function SinglePartPreviewStage(props: { readonly partId: string }) {',
    '  const spec = PREVIEW_PARTS[props.partId]',
    '  if (!spec) {',
    '    return <div data-testid="single-part-preview-empty" className="text-xs text-muted-foreground">No preview</div>',
    '  }',
    '  const Comp = spec.Component',
    '  const renderProps: Record<string, unknown> = { ...spec.example }',
    '  if (spec.isContainer && renderProps.children === undefined) {',
    '    renderProps.children = <div className="rounded border border-dashed border-border px-3 py-1.5 text-xs text-muted-foreground">Sample</div>',
    '  }',
    '  return (',
    '    <TooltipProvider delayDuration={300}>',
    '      <div data-testid="single-part-preview-root" data-part-id={props.partId} className="flex min-h-screen w-full items-center justify-center bg-background p-3 text-foreground">',
    '        <SinglePartBoundary partId={props.partId}>',
    '          <div className="flex max-w-full items-center justify-center">',
    '            <Comp {...renderProps} />',
    '          </div>',
    '        </SinglePartBoundary>',
    '      </div>',
    '    </TooltipProvider>',
    '  )',
    '}',
    ''
  ].join('\n')

  writeFileSync(join(outDir, '_preview_parts.tsx'), partsModule)

  const entryFile = join(outDir, '_preview_entry.tsx')
  const entrySource = [
    `import type { ComponentType } from 'react'`,
    `import { createRoot } from 'react-dom/client'`,
    `import { App } from './app.tsx'`,
    `import { SinglePartPreviewStage } from './_preview_parts.tsx'`,
    `const RootApp = App as ComponentType<{ readonly basepath?: string }>`,
    `const el = document.getElementById('app')`,
    `const previewPart = new URLSearchParams(window.location.search).get('part-preview')`,
    `if (el) {`,
    `  if (previewPart) {`,
    `    createRoot(el).render(<SinglePartPreviewStage partId={previewPart} />)`,
    `  } else {`,
    `    createRoot(el).render(<RootApp basepath="${PREVIEW_PREFIX}" />)`,
    `  }`,
    `}`,
    ''
  ].join('\n')
  writeFileSync(entryFile, entrySource)
  return entryFile
}
