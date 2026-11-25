/**
 * Pure formatting and dev-DOM inspection helpers for `plugins/devtools/panel.tsx`. Keeps
 * `DevtoolsProvider` concise (under 150 lines) and free of duplicate data transforms.
 */
import type { IDevtoolsNodeBindingRecord } from './runtime.ts'

/** Active tab identifiers in the Devtools floating drawer. */
export const DevtoolsTab = {
  /** Per-node binding summary with Studio jump links. */
  bindings: 'bindings',
  /** Live event-chain execution log. */
  chains: 'chains',
  /** Live store state inspector snapshots. */
  stores: 'stores'
} as const

/** Union of valid Devtools drawer tab keys. */
export type DevtoolsTab = keyof typeof DevtoolsTab

/** Maximum serialized preview length rendered per store snapshot card. */
const MAX_PREVIEW_CHARS = 800

/** Builds a jump-to-metadata Studio URL (`/studio/<project>/<page>#<nodeId>`). */
export function buildStudioJumpUrl(project: string, page: string, nodeId: string): string {
  /** Normalized project slug with leading/trailing slashes stripped. */
  const cleanProject = project.replace(/^\/+|\/+$/g, '') || 'default'
  /** Normalized page identifier with leading/trailing slashes stripped. */
  const cleanPage = page.replace(/^\/+|\/+$/g, '') || 'index'
  return `/studio/${cleanProject}/${cleanPage}#${encodeURIComponent(nodeId)}`
}

/** Safely formats an arbitrary store or prop value into a bounded JSON preview string. */
export function formatJsonPreview(value: unknown): string {
  try {
    /** Pretty-printed JSON string for inspection. */
    const raw = JSON.stringify(value, null, 2)
    if (raw === undefined) return 'undefined'
    if (raw.length <= MAX_PREVIEW_CHARS) return raw
    return `${raw.slice(0, MAX_PREVIEW_CHARS)}\n...`
  } catch (error) {
    return `[unserializable: ${error instanceof Error ? error.message : String(error)}]`
  }
}

/**
 * Merges explicitly registered node bindings with dev-mode DOM `[data-node]` / `window.__partProps`
 * entries.
 */
export function collectVisibleNodeBindings(
  registered: readonly IDevtoolsNodeBindingRecord[],
  defaultProject: string
): readonly IDevtoolsNodeBindingRecord[] {
  /** Index of already-registered nodes keyed by `nodeId`. */
  const seen = new Set<string>()
  /** Combined node list preserving registration order. */
  const out: IDevtoolsNodeBindingRecord[] = []
  for (const rec of registered) {
    seen.add(rec.nodeId)
    out.push(rec)
  }
  if (typeof window === 'undefined' || typeof document === 'undefined') return out
  /** Dev-mode live prop map populated by `devRecord` (`framework/core/dev.ts`). */
  const partProps = (
    window as unknown as {
      __partProps?: Readonly<Record<string, Readonly<Record<string, unknown>>>>
    }
  ).__partProps
  /** Current page slug inferred from `location.pathname`. */
  const inferredPage = window.location.pathname.replace(/^\/+|\/+$/g, '') || 'index'
  /** Rendered dev-mode node wrappers carrying `data-node` and `data-part`. */
  const elements = document.querySelectorAll('[data-node]')
  for (let i = 0; i < elements.length; i += 1) {
    /** Current DOM element annotated by dev codegen. */
    const el = elements[i]
    const nodeId = el.getAttribute('data-node')
    if (!nodeId || seen.has(nodeId)) continue
    seen.add(nodeId)
    const part = el.getAttribute('data-part') ?? 'unknown'
    const propsMap = partProps?.[nodeId]
    const bindings = propsMap
      ? Object.keys(propsMap).map((prop) => ({ prop, kind: 'other' as const, target: prop }))
      : []
    out.push({
      nodeId,
      part,
      page: inferredPage,
      project: defaultProject,
      sourcePath: `pages/${inferredPage}.json`,
      stores: [],
      derives: [],
      bindings,
      updatedAt: 0
    })
  }
  return out
}
