/**
 * Compact, workflow-oriented project skill markdown generator (`@migaia/partom-cli`): Follows
 * progressive disclosure — summarizes project stats, canonical address grammar, MCP
 * tools/resources, and the locate -> contract -> dry-run -> check workflow without dumping every
 * unit into one unbounded file.
 */
import {
  buildGraph,
  buildUnitContractSchema,
  EDIT_COMMANDS,
  extractUnitDescription,
  extractUnitTitle,
  resolveLocalizedText,
  scanProject,
  unitKey,
  type IGraph,
  type IProject,
  type IUnit
} from '@migaia/part-host'
import { MCP_TOOL_DEFS } from './mcp-tools.ts'
import { renderAuthoringReference } from './skill/authoring.ts'
import { skillText } from './skill/command.ts'

/** Files of a project skill folder: path relative to the folder, then text. */
export type IProjectSkillFiles = Readonly<Record<string, string>>

/** Folder of the generated references inside a skill folder; the generator owns it. */
export const SKILL_REFERENCES_DIR = 'references'

/** Locale the skill text resolves localized titles and descriptions in. */
const SKILL_LOCALE = 'en'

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
    '- Units: `store:<id>`, `derive:<id>`, `resource:<id>`, `effect:<id>`, `model:<id>`, `context:<id>`, `theme:<id>`, `style:<id>`, `rules:<id>#<path>`, `flow:<id>`, `part:<id>`, `errors:<id>#<CODE>`, `messages:<id>#<key>`',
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

/** Skill name: `<org>-<project>`, lowercased, characters outside `[a-z0-9-]` replaced by `-`. */
function skillNameOf(project: IProject): string {
  return `${project.info.org}-${project.info.project}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-')
}

/** Units of `project` grouped by kind; kinds and units keep scan order. */
function unitsByKind(project: IProject): Map<string, IUnit[]> {
  /** Units per kind. */
  const groups = new Map<string, IUnit[]>()
  for (const unit of project.units.values()) {
    /** Units of this kind so far. */
    const group = groups.get(unit.kind)
    if (group === undefined) groups.set(unit.kind, [unit])
    else group.push(unit)
  }
  return groups
}

/**
 * One reference section of `unit`: address, title, description, origin, file, and its contract as
 * `contract_get` returns it: the input and output (`io`) when the kind has one, else the declared
 * config.
 */
function unitSection(project: IProject, graph: IGraph, unit: IUnit): string {
  /** Canonical address. */
  const address = unitKey(unit.kind, unit.id)
  /** Config as a plain record, for the title and description readers. */
  const config = unit.config as unknown as Readonly<Record<string, unknown>>
  /** Resolved title. */
  const title = resolveLocalizedText(extractUnitTitle(config), SKILL_LOCALE)
  /** Resolved description. */
  const description = resolveLocalizedText(extractUnitDescription(config), SKILL_LOCALE)
  /** Contract of the unit, as `contract_get` returns it. */
  const contract = buildUnitContractSchema(project, graph, address)
  /** Label and value shown: the input and output, else the declared config. */
  const [label, value] =
    contract.io === undefined ? ['Config', contract.config] : ['Input and output', contract.io]
  return [
    `## \`${address}\``,
    '',
    ...(title === '' ? [] : [`- **Title:** ${title}`]),
    ...(description === '' ? [] : [`- **Description:** ${description}`]),
    `- **Origin:** ${unit.origin}${unit.source === undefined ? '' : ` (${unit.source})`}`,
    `- **File:** \`${unit.path}\``,
    ...(value === undefined
      ? []
      : ['', `${label}:`, '', '```json', JSON.stringify(value, null, 2), '```']),
    ''
  ].join('\n')
}

/** Reference file text of one unit kind. */
function kindReference(
  project: IProject,
  graph: IGraph,
  kind: string,
  units: readonly IUnit[]
): string {
  return [
    `# ${kind} units (${units.length})`,
    '',
    'Contracts as the MCP tool `contract_get` returns them: input and output when the kind has them, else the declared config.',
    '',
    ...units.map((unit) => unitSection(project, graph, unit))
  ].join('\n')
}

/** `llms.txt` (llmstxt.org layout) linking the entry and every reference. */
function llmsText(project: IProject, references: readonly string[]): string {
  return [
    `# ${project.info.title ?? `${project.info.org}/${project.info.project}`}`,
    '',
    `> Part project \`${project.info.org}/${project.info.project}\`: workflow skill and unit contracts for coding agents.`,
    '',
    '## Docs',
    '',
    '- [SKILL.md](SKILL.md): workflow, address grammar, MCP tools and CLI commands',
    ...references.map((rel) => `- [${rel}](${rel})`),
    ''
  ].join('\n')
}

/**
 * Every file of the project skill folder: `SKILL.md` (frontmatter, the workflow summary and the
 * reference list), `references/authoring.md` (how to write metadata), one `references/<kind>.md`
 * per unit kind present, `references/commands.md` (catalog commands) and `llms.txt`. Linear in
 * units; equal projects give identical files.
 */
export function renderProjectSkillFiles(project: IProject): IProjectSkillFiles {
  /** Graph the contracts resolve addresses against. */
  const graph = buildGraph(project)
  /** Files by relative path. */
  const files: Record<string, string> = {}
  /** Authoring reference path. */
  const authoring = `${SKILL_REFERENCES_DIR}/authoring.md`
  files[authoring] = renderAuthoringReference(project)
  /** Reference lines of the entry. */
  const listed: string[] = [
    `- [\`${authoring}\`](${authoring}): how to write metadata: files, factories, page JSON, rules`
  ]
  for (const [kind, units] of unitsByKind(project)) {
    /** Reference path. */
    const rel = `${SKILL_REFERENCES_DIR}/${kind}.md`
    files[rel] = kindReference(project, graph, kind, units)
    listed.push(`- [\`${rel}\`](${rel}): ${units.length} ${kind} units`)
  }
  /** Command reference path. */
  const commands = `${SKILL_REFERENCES_DIR}/commands.md`
  files[commands] = skillText()
  listed.push(`- [\`${commands}\`](${commands}): catalog service commands`)
  files['SKILL.md'] = [
    '---',
    `name: ${skillNameOf(project)}`,
    `description: Work on the part project ${project.info.org}/${project.info.project}: find units and nodes, read their contracts, write metadata, edit through dry runs, then check.`,
    '---',
    '',
    renderProjectSkillMarkdown(project),
    '## References',
    '',
    ...listed,
    ''
  ].join('\n')
  files['llms.txt'] = llmsText(
    project,
    Object.keys(files).filter((rel) => rel.startsWith(`${SKILL_REFERENCES_DIR}/`))
  )
  return files
}

/** Scans `projectRoot` and generates its compact workflow skill markdown document. */
export async function generateProjectSkill(projectRoot: string): Promise<string> {
  const project = await scanProject(projectRoot)
  return renderProjectSkillMarkdown(project)
}
