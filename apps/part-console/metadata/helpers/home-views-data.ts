/**
 * Declared helper unit (`defineHelper`): pure data normalization, slug derivation, preset card
 * projection, and form submission validation for `console-tenant-home` and
 * `console-workspace-view`.
 */
import type { FormEvent } from 'react'
import { defineHelper } from '@migaia/part-host'
import type { ITianshuActivityItem, ITianshuPresetCard } from '@migaia/part-plugin-shadcn'
import { tConsole } from '../messages/console.ts'
import { formatAuditSentence, formatRelativeTime } from './format.ts'
import { formatTenantName, parseMePayload } from './shell-data.ts'

/** Valid lowercase slug matcher. */
export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/

/** Normalized workspace summary. */
export type IHomeWorkspace = { readonly id: string; readonly title: string }

/** Normalized project summary. */
export type IHomeProject = {
  readonly id: string
  readonly title: string
  readonly workspace: string
  readonly preset?: string
}

/** Derives a valid lowercase slug from any display title (ASCII or CJK). */
export function deriveSlugFromTitle(title: string, prefix: string): string {
  const ascii = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  if (ascii.length >= 2) return ascii.slice(0, 32)
  let hash = 0
  for (let i = 0; i < title.length; i += 1) {
    hash = (hash * 31 + title.charCodeAt(i)) >>> 0
  }
  return `${prefix}-${((hash % 9000) + 1000).toString(36)}`
}

/** Resolves tenant display name and optional Demo tenant id from `catalog.me`. */
export function parseTenantContext(
  meRaw: unknown,
  tenantId: string,
  displayName: string,
  email: string,
  locale: string
): { readonly tenantName: string; readonly demoTenantId: string } {
  const me = parseMePayload(meRaw)
  const userName = displayName || me.userDisplayName || email || me.userEmail
  const matched = me.tenants.find((t) => t.id === tenantId)
  const demo = me.tenants.find((t) => t.name === 'Demo' || t.id === 'demo')
  return {
    tenantName: formatTenantName(matched, tenantId, userName, locale),
    demoTenantId: demo?.id ?? ''
  }
}

/** Normalizes `catalog.workspaces`. */
export function normalizeHomeWorkspaces(raw: unknown): readonly IHomeWorkspace[] {
  if (!Array.isArray(raw)) return []
  const out: IHomeWorkspace[] = []
  for (const item of raw) {
    const rec = item as Record<string, unknown>
    const id = typeof rec.id === 'string' ? rec.id : ''
    if (id === '') continue
    const title = typeof rec.title === 'string' && rec.title.trim() !== '' ? rec.title.trim() : id
    out.push({ id, title })
  }
  return out
}

/** Normalizes `catalog.projects`. */
export function normalizeHomeProjects(raw: unknown, fallbackWorkspace: string): readonly IHomeProject[] {
  if (!Array.isArray(raw)) return []
  const out: IHomeProject[] = []
  for (const item of raw) {
    const rec = item as Record<string, unknown>
    const id = typeof rec.id === 'string' ? rec.id : ''
    if (id === '') continue
    const title = typeof rec.title === 'string' && rec.title.trim() !== '' ? rec.title.trim() : id
    const workspace = typeof rec.workspace === 'string' ? rec.workspace : fallbackWorkspace
    const preset = typeof rec.preset === 'string' ? rec.preset : undefined
    out.push({ id, title, workspace, ...(preset !== undefined ? { preset } : {}) })
  }
  return out
}

/** Normalizes recent audit entries into localized `TianshuActivityTimeline` items. */
export function normalizeHomeActivity(raw: unknown, locale: string): readonly ITianshuActivityItem[] {
  if (!Array.isArray(raw)) return []
  const out: ITianshuActivityItem[] = []
  for (let i = 0; i < Math.min(raw.length, 6); i += 1) {
    const rec = raw[i] as Record<string, unknown>
    const rel = formatRelativeTime(
      (rec.createdAt ?? rec.at ?? rec.timestamp) as string | number | undefined,
      locale
    )
    out.push({
      id: typeof rec.id === 'string' ? rec.id : `act-${i}`,
      title: formatAuditSentence(
        {
          command: typeof rec.command === 'string' ? rec.command : undefined,
          action: typeof rec.action === 'string' ? rec.action : undefined,
          actor: typeof rec.actor === 'string' ? rec.actor : undefined,
          target: typeof rec.target === 'string' ? rec.target : undefined,
          project: typeof rec.project === 'string' ? rec.project : undefined,
          workspace: typeof rec.workspace === 'string' ? rec.workspace : undefined
        },
        locale
      ),
      when: rel.relative,
      tone: i === 0 ? 'accent' : undefined
    })
  }
  return out
}

/** Builds selectable preset cards combining built-ins and tenant-defined presets. */
export function buildPresetCards(raw: unknown, locale: string): readonly ITianshuPresetCard[] {
  const cards: ITianshuPresetCard[] = [
    { id: 'nova-zinc', title: tConsole(locale, 'preset.cardAdminTitle'), description: tConsole(locale, 'preset.cardAdminDesc') },
    { id: 'tianshu-default', title: tConsole(locale, 'preset.cardLandingTitle'), description: tConsole(locale, 'preset.cardLandingDesc') },
    { id: 'blank', title: tConsole(locale, 'preset.cardBlankTitle'), description: tConsole(locale, 'preset.cardBlankDesc') }
  ]
  const seen = new Set(cards.map((c) => c.id))
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const rec = item as Record<string, unknown>
      const id = typeof rec.id === 'string' ? rec.id.trim() : ''
      if (id === '' || seen.has(id)) continue
      seen.add(id)
      const title = typeof rec.name === 'string' && rec.name.trim() !== '' ? rec.name.trim() : id
      cards.push({ id, title, description: id })
    }
  }
  return cards
}

/** Validates and submits the Create Workspace dialog. */
export function submitWorkspaceDialog(
  event: FormEvent<HTMLFormElement>,
  opts: {
    readonly title?: string
    readonly slug?: string
    readonly locale: string
    readonly onSlugChange?: (val: string) => void
    readonly onCreate?: () => void
    readonly setNameError: (msg: string) => void
    readonly setSlugError: (msg: string) => void
    readonly setAdvancedOpen: (open: boolean) => void
    readonly setOpen: (open: boolean) => void
    readonly setSlugTouched: (t: boolean) => void
    readonly nameInput: HTMLInputElement | null
    readonly slugInput: HTMLInputElement | null
  }
): void {
  event.preventDefault()
  const title = (opts.title ?? '').trim()
  const slug = (opts.slug ?? '').trim() || (title !== '' ? deriveSlugFromTitle(title, 'ws') : '')
  if (title === '') {
    opts.setNameError(tConsole(opts.locale, 'workspace.nameRequired'))
    opts.setSlugError('')
    opts.nameInput?.focus()
    return
  }
  if (!SLUG_PATTERN.test(slug)) {
    opts.setNameError('')
    opts.setSlugError(tConsole(opts.locale, 'workspace.slugInvalid'))
    opts.setAdvancedOpen(true)
    opts.slugInput?.focus()
    return
  }
  if (slug !== (opts.slug ?? '').trim()) opts.onSlugChange?.(slug)
  opts.setNameError('')
  opts.setSlugError('')
  opts.setOpen(false)
  opts.setSlugTouched(false)
  opts.onCreate?.()
}

/** Validates and submits the Create Project dialog. */
export function submitProjectDialog(
  event: FormEvent<HTMLFormElement>,
  opts: {
    readonly title?: string
    readonly slug?: string
    readonly locale: string
    readonly onSlugChange?: (val: string) => void
    readonly onCreate?: () => void
    readonly setNameError: (msg: string) => void
    readonly setSlugError: (msg: string) => void
    readonly setAdvancedOpen: (open: boolean) => void
    readonly setOpen: (open: boolean) => void
    readonly setSlugTouched: (t: boolean) => void
    readonly nameInput: HTMLInputElement | null
    readonly slugInput: HTMLInputElement | null
  }
): void {
  event.preventDefault()
  const title = (opts.title ?? '').trim()
  const slug = (opts.slug ?? '').trim() || (title !== '' ? deriveSlugFromTitle(title, 'proj') : '')
  if (title === '') {
    opts.setNameError(tConsole(opts.locale, 'project.nameRequired'))
    opts.setSlugError('')
    opts.nameInput?.focus()
    return
  }
  if (!SLUG_PATTERN.test(slug)) {
    opts.setNameError('')
    opts.setSlugError(tConsole(opts.locale, 'project.errInvalidSlug'))
    opts.setAdvancedOpen(true)
    opts.slugInput?.focus()
    return
  }
  if (slug !== (opts.slug ?? '').trim()) opts.onSlugChange?.(slug)
  opts.setNameError('')
  opts.setSlugError('')
  opts.setOpen(false)
  opts.setSlugTouched(false)
  opts.onCreate?.()
}

export default defineHelper({})
