/** Pure idle project-summary projector and depth-option builder for the Project Map inspector. */
import { defineHelper } from '@migaia/part-host'
import type { IGraph3dData } from '@migaia/part-plugin-graphics'
import type { ITianshuSegmentOption } from '@migaia/part-plugin-shadcn'
import { govKindLabel } from './gov-labels.ts'
import { sanitizeLocationPath } from './map-contract.ts'
import type { IProjectMapNodeMeta } from './map-graph.ts'
import { tConsole } from '../messages/console.ts'

/** Extracts sanitized `file[:line]` location string from a matching node detail payload. */
export function resolveNodeLocation(
  dn: Record<string, unknown> | null | undefined,
  matches: boolean
): string | undefined {
  if (!matches || dn == null) return undefined
  const loc = dn.loc as { readonly file?: string; readonly line?: number } | undefined
  const rawFile =
    typeof loc?.file === 'string' ? loc.file : typeof dn.file === 'string' ? dn.file : undefined
  const file = sanitizeLocationPath(rawFile)
  if (file === undefined) return undefined
  const line =
    typeof loc?.line === 'number' ? loc.line : typeof dn.line === 'number' ? dn.line : undefined
  return line !== undefined ? `${file}:${line}` : file
}

/** Builds localized depth selector options for the Project Map inspector. */
export function buildMapDepthOptions(locale: string): readonly ITianshuSegmentOption[] {
  return [
    { id: '0', label: tConsole(locale, 'map.depthAll') },
    { id: '1', label: '1' },
    { id: '2', label: '2' },
    { id: '3', label: '3' }
  ]
}

/** Builds the idle project summary inspector model shown when no graph node is selected. */
export function buildProjectSummaryInspector(
  graph: IGraph3dData,
  localDepth: number,
  locale: string,
  projectTitle: string,
  metaById?: ReadonlyMap<string, IProjectMapNodeMeta>
) {
  const depthOptions = buildMapDepthOptions(locale)
  const pageNodes = graph.nodes.filter((node) => node.kind === 'page').slice(0, 8)
  const label = projectTitle !== '' ? projectTitle : tConsole(locale, 'map.projectSummary')
  return {
    kindLabel: tConsole(locale, 'nav.scopeProject'),
    title: label,
    titleMono: false,
    address: label,
    location: undefined,
    description: tConsole(locale, 'map.selectNodeHint'),
    contractRows: [
      { id: 'nodes', label: tConsole(locale, 'common.kind'), value: `${graph.nodes.length}` },
      {
        id: 'edges',
        label: tConsole(locale, 'map.outgoingLabel'),
        value: `${graph.edges.length}`
      }
    ],
    incoming: [],
    outgoing: pageNodes.map((pageNode) => {
      const meta = metaById?.get(pageNode.id)
      return {
        key: pageNode.id,
        id: pageNode.id,
        label: meta?.label ?? pageNode.label,
        mono: meta ? !meta.hasTitle : true,
        edgeKind: govKindLabel(locale, 'page'),
        nodeKind: pageNode.kind
      }
    }),
    usedBy: [],
    depth: String(localDepth),
    depthOptions
  }
}

export default defineHelper({})
