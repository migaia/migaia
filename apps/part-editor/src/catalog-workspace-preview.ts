/**
 * Generates the single-preview-runtime entry (`_preview_entry.tsx` + `_preview_parts.tsx`) inside a
 * workspace's `outDir`. Normal `/__preview/` loads `<App />`;
 * `/__preview/?part-preview=<id>&lang=zh` mounts ONLY that single part with its declared
 * `editor.examples[0]` and `editor.preview` specification inside the project's real theme and a
 * React ErrorBoundary — with zero part-id branching.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  resolvePartId,
  type IPartPreviewParent,
  type IPartPreviewSpec,
  type IProject,
  type IUnit
} from '@migaia/part-host'
import { PREVIEW_PREFIX, PreviewFallbackText } from './text.ts'

/** Writes `content` to `filePath` only when missing or modified so Vite skips redundant HMR. */
function writeIfChanged(filePath: string, content: string): void {
  if (existsSync(filePath) && readFileSync(filePath, 'utf8') === content) return
  mkdirSync(dirname(filePath), { recursive: true })
  writeFileSync(filePath, content)
}

/** Part config fields the preview registry reads. */
type IPreviewPartConfig = {
  readonly component?: string
  readonly role?: string
  readonly container?: boolean
  readonly editor?: {
    readonly examples?: readonly Record<string, unknown>[]
    readonly preview?: IPartPreviewSpec
  }
  readonly examples?: readonly Record<string, unknown>[]
}

/** True for a part the single-part preview registers: it exports a component and is not a cell. */
function isPreviewablePart(unit: IUnit): boolean {
  if (unit.kind !== 'part') return false
  if (unit.id.startsWith('shadcn:tianshu-') || unit.id.startsWith('studio:')) return false
  /** Part config. */
  const cfg = unit.config as IPreviewPartConfig
  if (cfg.role === 'cell') return false
  return typeof cfg.component === 'string' && cfg.component.length > 0 && existsSync(unit.file)
}

/**
 * Generated alias of ancestor part `unit`. A part the registry leaves out (a cell, a studio part)
 * is imported on first use under a `ParentComp_` alias, so the child still mounts inside it.
 * Returns undefined for an ancestor with no component to import.
 */
function previewParentAlias(
  unit: IUnit,
  aliases: Map<string, string>,
  imports: string[]
): string | undefined {
  /** Alias already registered or imported for this ancestor. */
  const known = aliases.get(unit.id)
  if (known !== undefined) return known
  /** Exported component of the ancestor. */
  const component = (unit.config as IPreviewPartConfig).component
  if (typeof component !== 'string' || component.length === 0) return undefined
  /** New import alias of the ancestor component. */
  const alias = `ParentComp_${aliases.size}`
  aliases.set(unit.id, alias)
  imports.push(`import { ${component} as ${alias} } from ${JSON.stringify(unit.file)}`)
  return alias
}

/**
 * Emits the `parents` field of a registry entry: each declared ancestor as its generated component
 * alias and props, outermost first. An ancestor that resolves to no part, or to several, is left
 * out; the project check reports it.
 */
function emitPreviewParents(
  project: IProject,
  parents: readonly IPartPreviewParent[],
  aliases: Map<string, string>,
  imports: string[]
): string {
  /** Emitted ancestor records. */
  const out: string[] = []
  for (const parent of parents) {
    /** Resolved ancestor part. */
    const res = resolvePartId(project, parent.part)
    /** Generated alias of the ancestor component. */
    const alias =
      res.status === 'found' ? previewParentAlias(res.unit, aliases, imports) : undefined
    if (alias === undefined) continue
    out.push(`{ Component: ${alias}, props: ${JSON.stringify(parent.props ?? {})} }`)
  }
  return `parents: [${out.join(', ')}]`
}

/** Writes `_preview_parts.tsx` and `_preview_entry.tsx` into `outDir` and returns the entry path. */
export function writePreviewRuntimeEntries(project: IProject, outDir: string): string {
  /** Import statements emitted at the top of `_preview_parts.tsx`. */
  const imports: string[] = [
    `import { Component, createElement, Fragment, type ComponentType, type ReactNode } from 'react'`,
    `import { normalizeUiLocale, resolveLocalizedExampleProps, resolveLocalizedText, type IPartPreviewChild, type IPartPreviewElement, type IPartPreviewSpec } from '@migaia/part-host'`,
    `import { TooltipProvider } from '@migaia/part-plugin-shadcn/ui/tooltip'`
  ]
  /** Part entries emitted into the generated `PREVIEW_PARTS` registry. */
  const entries: string[] = []
  /** Parts the registry holds, in project order. */
  const parts = [...project.units.values()].filter(isPreviewablePart)
  /** Generated import alias of each registered part component, by part id. */
  const aliases = new Map(parts.map((unit, index) => [unit.id, `PartComp_${index}`]))

  for (const u of parts) {
    const cfg = u.config as IPreviewPartConfig
    /** Exported React component symbol name declared by the part. */
    const compName = cfg.component as string
    /** Unique generated import alias for the part component. */
    const alias = aliases.get(u.id) as string
    /** First declared example prop map for this part. */
    const exampleProps = cfg.editor?.examples?.[0] ?? cfg.examples?.[0] ?? {}
    /** Optional declarative preview specification owned by this part. */
    const previewSpec = cfg.editor?.preview
    imports.push(`import { ${compName} as ${alias} } from ${JSON.stringify(u.file)}`)
    /** Emitted ancestor list, empty when the part declares none. */
    const parentsField = emitPreviewParents(project, previewSpec?.parents ?? [], aliases, imports)
    entries.push(
      `  ${JSON.stringify(u.id)}: { Component: ${alias} as ComponentType<Record<string, unknown>>, example: ${JSON.stringify(exampleProps)}, isContainer: ${cfg.container === true ? 'true' : 'false'}, ${parentsField}${previewSpec ? `, preview: ${JSON.stringify(previewSpec)}` : ''} }`
    )
  }

  /** Localized fallback copy sourced from the editor's canonical text module. */
  const fallbackMessages = PreviewFallbackText

  /** Generated `_preview_parts.tsx` module source. */
  const partsModule = [
    ...imports,
    '',
    'type IPreviewSpec = {',
    '  readonly Component: ComponentType<Record<string, unknown>>',
    '  readonly example: Readonly<Record<string, unknown>>',
    '  readonly isContainer: boolean',
    '  readonly parents: readonly { readonly Component: ComponentType<Record<string, unknown>>; readonly props: Readonly<Record<string, unknown>> }[]',
    '  readonly preview?: IPartPreviewSpec',
    '}',
    '',
    'const PREVIEW_PARTS: Readonly<Record<string, IPreviewSpec>> = {',
    entries.join(',\n'),
    '}',
    '',
    `const FALLBACK_MESSAGES = ${JSON.stringify(fallbackMessages)} as const`,
    '',
    'function isPreviewElement(node: IPartPreviewChild): node is IPartPreviewElement {',
    "  return typeof node === 'object' && node !== null && 'tag' in node && typeof node.tag === 'string'",
    '}',
    '',
    'function renderPreviewChild(node: IPartPreviewChild, locale: string, key: number): ReactNode {',
    '  if (!isPreviewElement(node)) {',
    '    return <Fragment key={key}>{resolveLocalizedText(node, locale)}</Fragment>',
    '  }',
    '  const kids: ReactNode[] = []',
    '  if (node.text !== undefined) kids.push(resolveLocalizedText(node.text, locale))',
    '  if (node.children !== undefined) {',
    '    for (let i = 0; i < node.children.length; i += 1) {',
    '      const child = node.children[i]',
    '      if (child !== undefined) kids.push(renderPreviewChild(child, locale, i))',
    '    }',
    '  }',
    '  const elProps = node.className ? { key, className: node.className } : { key }',
    '  return createElement(node.tag, elProps, ...kids)',
    '}',
    '',
    'function hasVisibleExampleContent(renderProps: Readonly<Record<string, unknown>>): boolean {',
    "  for (const key of ['title', 'label', 'text', 'triggerLabel', 'description', 'caption']) {",
    '    const val = renderProps[key]',
    "    if (typeof val === 'string' && val.trim().length > 0) return true",
    '  }',
    '  if (Array.isArray(renderProps.items) && renderProps.items.length > 0) return true',
    '  if (Array.isArray(renderProps.menus) && renderProps.menus.length > 0) return true',
    '  return false',
    '}',
    '',
    'function wrapPreviewNode(preview: IPartPreviewSpec | undefined, inner: ReactNode, locale: string): ReactNode {',
    '  if (!preview) return inner',
    '  let content: ReactNode = inner',
    '  if (preview.before !== undefined || preview.after !== undefined) {',
    '    content = (',
    '      <Fragment>',
    '        {preview.before !== undefined ? renderPreviewChild(preview.before, locale, 0) : null}',
    '        {inner}',
    '        {preview.after !== undefined ? renderPreviewChild(preview.after, locale, 1) : null}',
    '      </Fragment>',
    '    )',
    '  }',
    '  if (preview.wrapper) {',
    "    const tags = preview.wrapper.split('>').map((s) => s.trim()).filter(Boolean)",
    '    let wrapped = content',
    '    for (let i = tags.length - 1; i >= 0; i -= 1) {',
    '      const tag = tags[i] as string',
    '      const attrs = i === 0 && preview.wrapperClassName ? { className: preview.wrapperClassName } : null',
    '      wrapped = createElement(tag, attrs, wrapped)',
    '    }',
    '    return preview.size?.className ? <div className={preview.size.className}>{wrapped}</div> : wrapped',
    '  }',
    '  if (preview.wrapperClassName) {',
    '    return <div className={preview.wrapperClassName}>{content}</div>',
    '  }',
    '  if (preview.size?.className) {',
    '    return <div className={preview.size.className}>{content}</div>',
    '  }',
    '  return content',
    '}',
    '',
    'function wrapPreviewParents(parents: IPreviewSpec["parents"], inner: ReactNode, locale: string): ReactNode {',
    '  let wrapped = inner',
    '  for (let i = parents.length - 1; i >= 0; i -= 1) {',
    '    const parent = parents[i] as IPreviewSpec["parents"][number]',
    '    wrapped = createElement(parent.Component, resolveLocalizedExampleProps(parent.props, locale), wrapped)',
    '  }',
    '  return wrapped',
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
    "export function SinglePartPreviewStage(props: { readonly partId: string; readonly locale?: 'en' | 'zh' }) {",
    '  const locale = normalizeUiLocale(props.locale)',
    '  const fallback = FALLBACK_MESSAGES[locale]',
    '  const spec = PREVIEW_PARTS[props.partId]',
    '  if (!spec) {',
    '    return <div data-testid="single-part-preview-empty" className="text-xs text-muted-foreground">{fallback.empty}</div>',
    '  }',
    '  const Comp = spec.Component',
    '  const renderProps: Record<string, unknown> = resolveLocalizedExampleProps(spec.example, locale)',
    '  if (spec.preview?.children && spec.preview.children.length > 0) {',
    '    renderProps.children = spec.preview.children.map((child, i) => renderPreviewChild(child, locale, i))',
    '  } else if (spec.isContainer && renderProps.children === undefined && spec.preview?.placeholder !== false) {',
    '    const explicitPlaceholder = spec.preview?.placeholder',
    '    if (explicitPlaceholder !== undefined && explicitPlaceholder !== true) {',
    '      const label = resolveLocalizedText(explicitPlaceholder, locale) || fallback.sample',
    '      renderProps.children = <div className="min-w-[120px] rounded border border-dashed border-border px-3 py-2 text-center text-xs text-muted-foreground">{label}</div>',
    '    } else if (explicitPlaceholder === true || !hasVisibleExampleContent(renderProps)) {',
    '      renderProps.children = <div className="min-w-[120px] rounded border border-dashed border-border px-3 py-2 text-center text-xs text-muted-foreground">{fallback.sample}</div>',
    '    }',
    '  }',
    '  return (',
    '    <TooltipProvider delayDuration={300}>',
    '      <div data-testid="single-part-preview-root" data-part-id={props.partId} className="flex min-h-screen w-full items-center justify-center bg-background p-3 text-foreground">',
    '        <SinglePartBoundary partId={props.partId}>',
    '          <div className="flex min-h-[48px] min-w-[120px] max-w-full items-center justify-center">',
    '            {wrapPreviewParents(spec.parents, wrapPreviewNode(spec.preview, <Comp {...renderProps} />, locale), locale)}',
    '          </div>',
    '        </SinglePartBoundary>',
    '      </div>',
    '    </TooltipProvider>',
    '  )',
    '}',
    ''
  ].join('\n')

  writeIfChanged(join(outDir, '_preview_parts.tsx'), partsModule)

  /** Generated `_preview_entry.tsx` entry path. */
  const entryFile = join(outDir, '_preview_entry.tsx')
  /** Optional `./themes.css` import when the project generated custom theme CSS. */
  const themesImport = existsSync(join(outDir, 'themes.css')) ? `import './themes.css'` : ''
  /** Generated `_preview_entry.tsx` module source. */
  const entrySource = [
    `import '@migaia/part-plugin-shadcn/theme.css'`,
    ...(themesImport ? [themesImport] : []),
    `import type { ComponentType } from 'react'`,
    `import { createRoot } from 'react-dom/client'`,
    `import { normalizeUiLocale } from '@migaia/part-host'`,
    `import { App } from './app.tsx'`,
    `import { SinglePartPreviewStage } from './_preview_parts.tsx'`,
    `const RootApp = App as ComponentType<{ readonly basepath?: string }>`,
    `const el = document.getElementById('app')`,
    `const params = new URLSearchParams(window.location.search)`,
    `const previewPart = params.get('part-preview')`,
    `const previewLang = normalizeUiLocale(params.get('lang'))`,
    `if (el) {`,
    `  document.documentElement.lang = previewLang`,
    `  if (previewPart) {`,
    `    createRoot(el).render(<SinglePartPreviewStage partId={previewPart} locale={previewLang} />)`,
    `  } else {`,
    `    createRoot(el).render(<RootApp basepath="${PREVIEW_PREFIX}" />)`,
    `  }`,
    `}`,
    ''
  ].join('\n')
  writeIfChanged(entryFile, entrySource)
  return entryFile
}
