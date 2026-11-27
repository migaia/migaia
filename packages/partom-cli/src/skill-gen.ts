/**
 * Compact, workflow-oriented project skill markdown generator (`@migaia/partom-cli`): Follows
 * progressive disclosure — summarizes project stats, canonical address grammar, MCP
 * tools/resources, and the locate -> contract -> dry-run -> check workflow without dumping every
 * unit into one unbounded file.
 */
import { EDIT_COMMANDS, scanProject, type IProject } from '@migaia/part-host'
import { MCP_TOOL_DEFS } from './mcp-tools.ts'

/** Generates a compact, bounded workflow skill markdown document from a scanned `IProject`. */
export function renderProjectSkillMarkdown(project: IProject): string {
  /** Canonical `<org>/<project>` identifier. */
  const projectId = `${project.info.org}/${project.info.project}`
  /** Unit counts grouped by kind in O(n). */
  const counts = new Map<string, number>()
  for (const unit of project.units.values()) {
    counts.set(unit.kind, (counts.get(unit.kind) ?? 0) + 1)
  }
  const summaryParts: string[] = [`pages=${project.pages.length}`]
  for (const [kind, count] of counts) summaryParts.push(`${kind}=${count}`)

  const out: string[] = [
    `# Project Skill: ${project.info.title ?? projectId}`,
    '',
    `- **Project:** \`${projectId}\` (${summaryParts.join(', ')})`,
    `- **Router:** \`${project.config.router ?? 'default'}\` | **HTTP:** \`${project.config.http ?? 'default'}\``,
    `- **Plugins:** ${(project.config.plugins ?? []).join(', ') || '(none)'}`,
    '',
    '## Canonical Address Grammar',
    '- Units: `store:<id>`, `derive:<id>`, `resource:<id>`, `effect:<id>`, `model:<id>`, `context:<id>`, `theme:<id>`, `part:<id>`, `errors:<id>#<CODE>`, `messages:<id>#<key>`',
    '- Pages & Nodes: `page:<id>`, `node:<page>/<id>`, `node:<page>/<id>#on.<event>`, `node:<page>/<id>#bind.<prop>`, `node:<page>/<id>#col.<field>`',
    '',
    '## Progressive-Disclosure Workflow',
    '1. **Check Focus & Locate:** Call `graph_focus` first if the user pointed you at a node on the editor map; otherwise call `graph_find` (text/kind filter) or `catalog_parts` / `catalog_units` (paginated with `limit`/`cursor`) to get canonical `address` values and exact `loc`.',
    '2. **Read Contract & Graph:** Every targeted MCP tool takes `{ "address": "<canonical-address>" }` (`contract_get`, `graph_node`, `graph_part`, `graph_store`, `graph_resource`, `graph_context`, `graph_event`, `graph_trace`, `graph_impact`), or read `partom://contract/<address>`, `partom://source/<address>`, `partom://types`, `partom://page-schema`. Use `catalog_integrations`, `project_integrations`, and `edit_integration` (with `dryRun: true`) to inspect and manage third-party integrations.',
    '3. **Dry-Run Edit:** Call `edit_node`, `edit_unit_config`, `create_unit`, `remove_unit`, or `rename` with `{ "address": "<canonical-address>", ..., "dryRun": true }` to inspect exact diffs and `check` findings before writing.',
    '4. **Apply & Verify:** Re-run without `dryRun`, then run `project_check` (optionally scoped by `{ "address": "..." }`) and `partom check --types`.',
    '',
    '## MCP Tools & Resources',
    `- **Tools:** ${MCP_TOOL_DEFS.map((t) => `\`${t.name}\``).join(', ')}`,
    '- **Resources:** `partom://types`, `partom://page-schema`, `partom://source/<address>`, `partom://contract/<address>`',
    '',
    '## CLI Commands',
    `- Check: \`partom check --project ${projectId} [--types]\``,
    `- Types & Page Schema: \`partom types --project ${projectId}\``,
    `- Generate: \`partom generate --project ${projectId}\``,
    `- Graph: \`partom graph --project ${projectId} overview\``,
    `- Edit (${Object.keys(EDIT_COMMANDS).join(' | ')}): \`partom edit --project ${projectId} <command> '<json>'\``,
    `- MCP Server: \`partom mcp --project ${projectId}\``,
    ''
  ]
  return out.join('\n')
}

/** Scans `projectRoot` and generates its compact workflow skill markdown document. */
export async function generateProjectSkill(projectRoot: string): Promise<string> {
  const project = await scanProject(projectRoot)
  return renderProjectSkillMarkdown(project)
}
