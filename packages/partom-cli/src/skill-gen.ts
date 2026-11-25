/**
 * Project skill markdown generator (`framework/skill-gen.ts`, Wave 6 Editor R15): Produces a
 * concise, agent-ready project skill document summarizing units, parts, fragments, stores,
 * resources, error codes, routes, and CLI/MCP edit commands in O(n) time.
 */
import { EDIT_COMMANDS } from '@migaia/part-host'
import { MCP_TOOL_DEFS } from './mcp.ts'
import { scanProject, type IProject, type IUnit } from '@migaia/part-host'

/** Renders a bullet list of units for one kind section, returning lines. */
function formatUnitLines(units: readonly IUnit[], project: IProject): readonly string[] {
  /** Formatted markdown bullet lines. */
  const lines: string[] = []
  for (const u of units) {
    const cfg = u.config
    if (cfg.kind === 'store') {
      /** Initial state fields detected statically. */
      const fields = project.storeShapes.get(u.id) ?? []
      const scope = cfg.scope ?? 'app'
      const extras = [
        `scope=${scope}`,
        ...(cfg.emit ? [`emit=${cfg.emit}`] : []),
        ...(cfg.source ? [`source=${cfg.source}`] : []),
        ...(cfg.persist ? [`persist=${cfg.persist.storage}`] : []),
        ...(fields.length > 0 ? [`fields=[${fields.join(', ')}]`] : [])
      ]
      lines.push(`- \`${u.id}\` (${u.path}) — ${extras.join(', ')}`)
    } else if (cfg.kind === 'resource') {
      /** Declared operation names on this resource. */
      const ops = Object.keys(cfg.operations)
      const reads = cfg.reads ?? []
      lines.push(`- \`${u.id}\` (${u.path}) — ops=[${ops.join(', ')}], reads=[${reads.join(', ')}]`)
    } else if (cfg.kind === 'effect') {
      const parts = [
        ...(cfg.reads.length > 0 ? [`reads=[${cfg.reads.join(', ')}]`] : []),
        ...(cfg.writes.length > 0 ? [`writes=[${cfg.writes.join(', ')}]`] : []),
        ...(cfg.resources.length > 0 ? [`resources=[${cfg.resources.join(', ')}]`] : []),
        ...(cfg.raises && cfg.raises.length > 0 ? [`raises=[${cfg.raises.join(', ')}]`] : [])
      ]
      lines.push(`- \`${u.id}\` (${u.path})${parts.length > 0 ? ` — ${parts.join(', ')}` : ''}`)
    } else if (cfg.kind === 'derive') {
      lines.push(`- \`${u.id}\` (${u.path}) — reads=[${cfg.reads.join(', ')}]`)
    } else if (cfg.kind === 'context') {
      lines.push(`- \`${u.id}\` (${u.path}) — fields=[${Object.keys(cfg.fields).join(', ')}]`)
    } else if (cfg.kind === 'model') {
      lines.push(`- \`${u.id}\` (${u.path}) — fields=[${Object.keys(cfg.fields).join(', ')}]`)
    } else if (cfg.kind === 'part') {
      const propNames = Object.keys(cfg.props)
      const evNames = cfg.events
      lines.push(
        `- \`${u.id}\` [${u.origin}${u.source ? `:${u.source}` : ''}] (${u.path}) — props=[${propNames.join(', ')}], events=[${evNames.join(', ')}]`
      )
    } else {
      lines.push(`- \`${u.id}\` (${u.path})`)
    }
  }
  return lines
}

/** Generates a complete project skill markdown document from a scanned `IProject`. */
export function renderProjectSkillMarkdown(project: IProject): string {
  /** Canonical `<org>/<project>` identifier. */
  const projectId = `${project.info.org}/${project.info.project}`
  /** Units grouped by kind in a single O(n) pass. */
  const byKind = new Map<string, IUnit[]>()
  for (const unit of project.units.values()) {
    const bucket = byKind.get(unit.kind)
    if (bucket) bucket.push(unit)
    else byKind.set(unit.kind, [unit])
  }

  /** Markdown output lines assembled in order. */
  const out: string[] = [
    `# Project Skill: ${project.info.title ?? projectId}`,
    '',
    `- **Project ID:** \`${projectId}\``,
    `- **Plugins:** ${(project.config.plugins ?? []).join(', ') || '(none)'}`,
    `- **Router:** \`${project.config.router ?? 'default'}\` | **HTTP:** \`${project.config.http ?? 'default'}\``,
    ''
  ]

  out.push('## Routes & Pages')
  if (project.pages.length === 0) {
    out.push('- (none)')
  } else {
    for (const page of project.pages) {
      const route = page.route ?? `/${page.id}`
      const meta = [
        `route=\`${route}\``,
        ...(page.layout ? [`layout=\`${page.layout}\``] : []),
        ...(page.onMount ? [`onMount=\`${page.onMount}\``] : []),
        ...(page.guard ? [`guard=\`${page.guard}\``] : []),
        ...(page.redirect ? [`redirect=\`${page.redirect}\``] : [])
      ]
      out.push(`- \`${page.id}\` (${page.path}) — ${meta.join(', ')}`)
    }
  }
  out.push('')

  /** Ordered unit sections to emit in the skill doc. */
  const sections: readonly { readonly kind: string; readonly title: string }[] = [
    { kind: 'store', title: 'Stores' },
    { kind: 'derive', title: 'Derives' },
    { kind: 'resource', title: 'Resources' },
    { kind: 'effect', title: 'Effects' },
    { kind: 'context', title: 'Contexts' },
    { kind: 'model', title: 'Models' },
    { kind: 'hook', title: 'Hooks' },
    { kind: 'layout', title: 'Layouts' }
  ]
  for (const section of sections) {
    const list = byKind.get(section.kind) ?? []
    if (list.length === 0) continue
    out.push(`## ${section.title}`)
    out.push(...formatUnitLines(list, project))
    out.push('')
  }

  /** Error catalogs declared in `errors/*.ts`. */
  const errorUnits = byKind.get('errors') ?? []
  if (errorUnits.length > 0) {
    out.push('## Error Codes')
    for (const unit of errorUnits) {
      if (unit.config.kind !== 'errors') continue
      for (const [code, spec] of Object.entries(unit.config.codes)) {
        out.push(`- \`${unit.config.source}:${code}\` [${spec.severity}] — ${spec.message}`)
      }
    }
    out.push('')
  }

  /** Parts grouped by origin tier (`project`, `library`, `plugin`). */
  const allParts = byKind.get('part') ?? []
  out.push(`## Parts (${allParts.length})`)
  out.push(...formatUnitLines(allParts, project))
  out.push('')

  if (project.fragments.size > 0) {
    out.push(`## Fragments (${project.fragments.size})`)
    for (const frag of project.fragments.values()) {
      const slotNames = Object.keys(frag.definition.slots ?? {})
      out.push(`- \`${frag.id}\` [${frag.origin}] (${frag.path}) — slots=[${slotNames.join(', ')}]`)
    }
    out.push('')
  }

  out.push('## CLI & MCP Commands')
  out.push(`- Check: \`partom check --project ${projectId}\``)
  out.push(`- Generate: \`partom generate --project ${projectId}\``)
  out.push(`- Graph: \`partom graph --project ${projectId} overview\``)
  out.push(
    `- Edit (${Object.keys(EDIT_COMMANDS).join(' | ')}): \`partom edit --project ${projectId} <command> '<json>'\``
  )
  out.push(`- MCP Server: \`partom mcp --project ${projectId}\``)
  out.push(`- MCP Tools: ${MCP_TOOL_DEFS.map((t) => `\`${t.name}\``).join(', ')}`)
  out.push('')
  return out.join('\n')
}

/** Scans `projectRoot` and generates its agent-ready skill markdown document. */
export async function generateProjectSkill(projectRoot: string): Promise<string> {
  /** Scanned project model. */
  const project = await scanProject(projectRoot)
  return renderProjectSkillMarkdown(project)
}
