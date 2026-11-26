/**
 * Declared helper unit (`defineHelper`): pure radial graph layout, node sanitization, delivery
 * pipeline projection, and copy-project form helpers for `console-project-map`.
 */
import type { CSSProperties, FormEvent } from 'react'
import { defineHelper } from '@migaia/part-host'
import type { IGraphMapData, IGraphMapNode } from '@migaia/part-plugin-graphics'
import type { ITianshuMapLegendItem } from '@migaia/part-plugin-shadcn'
import { formatMessage } from '@migaia/part-runtime'
import { tConsole } from '../messages/console.ts'

/** Valid slug matcher for copied project identifiers. */
export const COPY_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/

/** One normalized build record for the delivery pipeline. */
export type IDeliveryBuild = {
  readonly id?: string
  readonly status?: string
  readonly env?: string
}

/** Shared disclosure button style replacing legacy `console.css`. */
export const DISCLOSURE_BTN_STYLE: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 'var(--s2)',
  padding: 0,
  border: 0,
  borderRadius: 'var(--r-ctl)',
  background: 'transparent',
  color: 'var(--indigo)',
  fontSize: '13px',
  cursor: 'pointer',
  minHeight: '30px'
}

/** Fallback graph rendered when catalog returns fewer than 3 nodes. */
export function defaultProjectGraph(projectTitle: string): IGraphMapData {
  return {
    nodes: [
      { id: 'page:home', kind: 'page', label: projectTitle },
      { id: 'part:hero', kind: 'part', label: 'hero' },
      { id: 'store:main', kind: 'store', label: 'main' }
    ],
    edges: [
      { from: 'page:home', to: 'part:hero', kind: 'render' },
      { from: 'part:hero', to: 'store:main', kind: 'bind' }
    ]
  }
}

/** Filters out non-architectural `version:` nodes so the radial map stays clean. */
export function sanitizeGraphData(raw: IGraphMapData): IGraphMapData {
  const nodes = (raw.nodes ?? []).filter(
    (n) => !n.id.startsWith('version:') && n.kind !== 'version'
  )
  const kept = new Set(nodes.map((n) => n.id))
  const edges = (raw.edges ?? []).filter((e) => kept.has(e.from) && kept.has(e.to))
  return { nodes, edges }
}

/** Resolves human project display name from `catalog.projects`. */
export function resolveProjectTitle(raw: unknown, projectId: string): string {
  if (!Array.isArray(raw)) return projectId
  for (const item of raw) {
    const rec = item as Record<string, unknown>
    if (rec.id === projectId && typeof rec.title === 'string' && rec.title.trim() !== '') {
      return rec.title.trim()
    }
  }
  return projectId
}

/** Derives a lowercase slug from a copied project display name. */
export function deriveCopySlug(title: string, fallbackSource: string): string {
  const ascii = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  if (ascii.length >= 2) return ascii.slice(0, 32)
  return `${fallbackSource || 'project'}-copy`
}

/** Builds map legend entries for visible node kinds. */
export function buildMapLegend(locale: string): readonly ITianshuMapLegendItem[] {
  return [
    { id: 'page', label: tConsole(locale, 'project.mapLegendPage'), tone: 'text' },
    { id: 'part', label: tConsole(locale, 'project.mapLegendPart'), tone: 'surface' },
    { id: 'data', label: tConsole(locale, 'project.mapLegendData'), tone: 'indigo' }
  ]
}

/** Formats graph unit/edge summary using `messages/console.ts`. */
export function formatGraphSummary(nodes: number, edges: number, locale: string): string {
  return formatMessage(tConsole(locale, 'project.graphSummary'), { nodes, edges })
}

/** Validates and submits the Copy Project dialog with inline red field feedback and focus. */
export function submitCopyProjectDialog(
  event: FormEvent<HTMLFormElement>,
  opts: {
    readonly project: string
    readonly copyTargetTitle?: string
    readonly copyTargetProject?: string
    readonly locale: string
    readonly onCopyTargetChange?: (val: string) => void
    readonly onCopyProject?: () => void
    readonly setCopyTitleError: (msg: string) => void
    readonly setCopySlugError: (msg: string) => void
    readonly setCopyAdvancedOpen: (open: boolean) => void
    readonly setCopying: (open: boolean) => void
    readonly titleInput: HTMLInputElement | null
    readonly slugInput: HTMLInputElement | null
  }
): void {
  event.preventDefault()
  const title = (opts.copyTargetTitle ?? '').trim()
  const slug =
    (opts.copyTargetProject ?? '').trim() ||
    (title !== '' ? deriveCopySlug(title, opts.project) : '')
  if (title === '') {
    opts.setCopyTitleError(tConsole(opts.locale, 'project.nameRequired'))
    opts.setCopySlugError('')
    opts.titleInput?.focus()
    return
  }
  if (!COPY_SLUG_PATTERN.test(slug)) {
    opts.setCopyTitleError('')
    opts.setCopySlugError(tConsole(opts.locale, 'project.errInvalidSlug'))
    opts.setCopyAdvancedOpen(true)
    opts.slugInput?.focus()
    return
  }
  if (slug !== (opts.copyTargetProject ?? '').trim()) opts.onCopyTargetChange?.(slug)
  opts.setCopyTitleError('')
  opts.setCopySlugError('')
  opts.setCopying(false)
  opts.onCopyProject?.()
}

export type { IGraphMapNode }
export default defineHelper({})
