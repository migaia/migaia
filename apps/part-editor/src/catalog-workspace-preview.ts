/**
 * Generates the single-preview-runtime entry (`_preview_entry.tsx` + `_preview_parts.tsx`) inside a
 * workspace's `outDir`. Normal `/__preview/` loads `<App />`;
 * `/__preview/?part-preview=<id>&lang=zh` mounts ONLY that single part with its declared
 * `editor.examples[0]` inside the project's real theme, valid HTML table ancestors for `table-*`
 * sub-parts, visible non-blank sizing, and a React ErrorBoundary — never rendering the full project
 * page.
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
    'const PREVIEW_LABELS = {',
    "  en: { sample: 'Example content', empty: 'No preview', left: 'Left', right: 'Right', trigger: 'Open preview' },",
    "  zh: { sample: '示例内容', empty: '暂无预览', left: '左侧', right: '右侧', trigger: '打开预览' }",
    '} as const',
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
    'function renderPartNode(partId: string, Comp: ComponentType<Record<string, unknown>>, renderProps: Record<string, unknown>, labels: (typeof PREVIEW_LABELS)[keyof typeof PREVIEW_LABELS]): ReactNode {',
    "  if (partId === 'shadcn:table-header' || partId === 'shadcn:table-body') {",
    '    return <table className="w-full border-collapse text-xs"><Comp {...renderProps} /></table>',
    '  }',
    "  if (partId === 'shadcn:table-row') {",
    '    return <table className="w-full border-collapse text-xs"><tbody><Comp {...renderProps} /></tbody></table>',
    '  }',
    "  if (partId === 'shadcn:table-head') {",
    '    return <table className="w-full border-collapse text-xs"><thead><tr><Comp {...renderProps} /></tr></thead></table>',
    '  }',
    "  if (partId === 'shadcn:table-cell') {",
    '    return <table className="w-full border-collapse text-xs"><tbody><tr><Comp {...renderProps} /></tr></tbody></table>',
    '  }',
    "  if (partId === 'shadcn:separator') {",
    '    return (',
    '      <div className="flex w-44 flex-col gap-2 py-2 text-xs text-muted-foreground">',
    '        <span>{labels.left}</span>',
    '        <Comp {...renderProps} />',
    '        <span>{labels.right}</span>',
    '      </div>',
    '    )',
    '  }',
    "  if (partId === 'layout:splitter') {",
    '    return (',
    '      <div className="h-28 w-56 overflow-hidden rounded border border-border">',
    '        <Comp {...renderProps}>',
    '          <div className="flex h-full items-center justify-center bg-muted/40 p-2 text-xs text-muted-foreground">{labels.left}</div>',
    '          <div className="flex h-full items-center justify-center bg-card p-2 text-xs text-muted-foreground">{labels.right}</div>',
    '        </Comp>',
    '      </div>',
    '    )',
    '  }',
    '  return <Comp {...renderProps} />',
    '}',
    '',
    "export function SinglePartPreviewStage(props: { readonly partId: string; readonly locale?: 'en' | 'zh' }) {",
    "  const labels = PREVIEW_LABELS[props.locale === 'zh' ? 'zh' : 'en']",
    '  const spec = PREVIEW_PARTS[props.partId]',
    '  if (!spec) {',
    '    return <div data-testid="single-part-preview-empty" className="text-xs text-muted-foreground">{labels.empty}</div>',
    '  }',
    '  const Comp = spec.Component',
    '  const renderProps: Record<string, unknown> = { ...spec.example }',
    "  if (props.partId === 'shadcn:alert-dialog' || props.partId === 'shadcn:dialog' || props.partId === 'shadcn:drawer' || props.partId === 'shadcn:sheet') {",
    '    if (!renderProps.triggerLabel && !renderProps.trigger) renderProps.triggerLabel = labels.trigger',
    '  }',
    '  if (spec.isContainer && renderProps.children === undefined) {',
    "    if (props.partId === 'shadcn:table') {",
    '      renderProps.children = <><thead><tr><th className="border-b border-border px-2 py-1 text-left font-medium">{labels.sample}</th></tr></thead><tbody><tr><td className="px-2 py-1">{labels.sample}</td></tr></tbody></>',
    "    } else if (props.partId === 'shadcn:table-header') {",
    '      renderProps.children = <tr><th className="px-2 py-1 text-left font-medium">{labels.sample}</th></tr>',
    "    } else if (props.partId === 'shadcn:table-body') {",
    '      renderProps.children = <tr><td className="px-2 py-1">{labels.sample}</td></tr>',
    "    } else if (props.partId === 'shadcn:table-row') {",
    '      renderProps.children = <td className="px-2 py-1">{labels.sample}</td>',
    "    } else if (props.partId === 'shadcn:table-head' || props.partId === 'shadcn:table-cell') {",
    '      renderProps.children = labels.sample',
    '    } else {',
    '      renderProps.children = <div className="min-w-[120px] rounded border border-dashed border-border px-3 py-2 text-center text-xs text-muted-foreground">{labels.sample}</div>',
    '    }',
    '  }',
    '  return (',
    '    <TooltipProvider delayDuration={300}>',
    '      <div data-testid="single-part-preview-root" data-part-id={props.partId} className="flex min-h-screen w-full items-center justify-center bg-background p-3 text-foreground">',
    '        <SinglePartBoundary partId={props.partId}>',
    '          <div className="flex min-h-[48px] min-w-[120px] max-w-full items-center justify-center">',
    '            {renderPartNode(props.partId, Comp, renderProps, labels)}',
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
    `const params = new URLSearchParams(window.location.search)`,
    `const previewPart = params.get('part-preview')`,
    `const previewLang = params.get('lang') === 'zh' ? 'zh' : 'en'`,
    `if (el) {`,
    `  if (previewPart) {`,
    `    createRoot(el).render(<SinglePartPreviewStage partId={previewPart} locale={previewLang} />)`,
    `  } else {`,
    `    createRoot(el).render(<RootApp basepath="${PREVIEW_PREFIX}" />)`,
    `  }`,
    `}`,
    ''
  ].join('\n')
  writeFileSync(entryFile, entrySource)
  return entryFile
}
