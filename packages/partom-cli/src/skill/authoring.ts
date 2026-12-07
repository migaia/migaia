/**
 * Authoring reference of a project skill folder (`references/authoring.md`): where each metadata
 * kind lives and which factory declares it, the page JSON fields and binding forms, the rules
 * `partom check` enforces, and this project's own files to copy from. The kind table, the page
 * fields and the thresholds come from `@migaia/part-host`, so the reference follows the host.
 */
import {
  generatePageJsonSchema,
  MAX_HELPER_CODE_LINES,
  MAX_PART_CODE_LINES,
  MAX_PART_JSX_ELEMENTS,
  MAX_UNIT_CODE_LINES,
  METADATA_TAXONOMY,
  type IMetadataTaxonomyEntry,
  type IProject
} from '@migaia/part-host'

/** Taxonomy groups that are files an author writes; the others are vocabularies or delivery. */
const WRITTEN_GROUPS: ReadonlySet<IMetadataTaxonomyEntry['group']> = new Set([
  'authored',
  'declarative',
  'project'
])

/** One rule `partom check` enforces: its finding code and what to write instead. */
type IAuthoringRule = { readonly code: string; readonly text: string }

/**
 * Metadata rules, one per finding code of the metadata checks in `@migaia/part-host`. The single
 * place the skill states them; thresholds come from the host constants.
 */
const AUTHORING_RULES: readonly IAuthoringRule[] = [
  {
    code: 'APP_PART_TOO_LARGE',
    text: `An app part stays within ${MAX_PART_CODE_LINES} code lines and ${MAX_PART_JSX_ELEMENTS} JSX elements; build larger views in page JSON or fragments.`
  },
  {
    code: 'APP_PART_COMPOSES',
    text: 'An app part renders at most one library or external component; composition belongs in page JSON or fragments.'
  },
  {
    code: 'APP_PART_STATE',
    text: 'Parts never call `useState`, `useReducer`, `useEffect` or `useLayoutEffect`: state goes in stores, computed values in derives, side effects in effects.'
  },
  {
    code: 'APP_PART_TEXT',
    text: 'Parts render no literal user-facing text and call no message function; the page sets their text props to `{ "$t": "<ns>:<key>" }`.'
  },
  {
    code: 'PART_FETCHES',
    text: 'Parts never call `fetch`, `httpRequest` or a resource; data comes from bindings and effects.'
  },
  {
    code: 'PART_EXAMPLE_MISSING',
    text: 'Library and plugin parts declare a non-empty `examples` (or `editor.examples`) array.'
  },
  {
    code: 'APP_HELPER_UI',
    text: `Files in \`helpers/\` and \`hooks/\` contain no JSX; a helper holds pure data functions within ${MAX_HELPER_CODE_LINES} code lines.`
  },
  {
    code: 'UNIT_TOO_LARGE',
    text: `An effect or derive stays within ${MAX_UNIT_CODE_LINES} code lines.`
  },
  {
    code: 'EFFECT_ACTION_SWITCH',
    text: 'One effect does one job: write one effect per behaviour instead of switching on a string action field.'
  },
  {
    code: 'PAGE_TOO_COARSE',
    text: 'A page is a tree of small parts, not one hand-written view part.'
  },
  {
    code: 'INLINE_STYLE_LAYOUT',
    text: 'Nodes use layout parts and design tokens, not an inline `style` object for layout, color or spacing.'
  },
  {
    code: 'THEME_RAW_CSS',
    text: 'Theme rules style registered part variants; no descendant selectors, `!important` or page-layout classes.'
  },
  {
    code: 'LOCALE_TERNARY_TEXT',
    text: "No `locale === 'zh' ? … : …` text in units; declare message keys in `messages/*.ts`."
  },
  {
    code: 'MESSAGE_KEY_MISSING',
    text: 'Every message key has a value for each required locale (`zh` and `en`).'
  },
  {
    code: 'MESSAGE_KEY_UNUSED',
    text: 'Every declared message key is referenced somewhere in the project.'
  },
  {
    code: 'UI_JARGON',
    text: 'User-facing copy has no implementation terms or raw paths, and `zh` copy has no untranslated English.'
  },
  {
    code: 'APP_HANDWRITTEN_UI',
    text: 'No hand-written TSX or CSS under the app `src/` outside its declared bootstrap files, and no raw GLSL inside parts.'
  },
  {
    code: 'APP_SRC_HANDWRITTEN_LOGIC',
    text: 'No hand-written client logic modules under the app `src/`; logic lives in units.'
  }
]

/** Path of the first project-owned unit of each kind, in scan order: the example to copy from. */
function examplesByKind(project: IProject): Map<string, string> {
  /** Example path per kind. */
  const examples = new Map<string, string>()
  for (const unit of project.units.values())
    if (unit.origin === 'project' && !examples.has(unit.kind)) examples.set(unit.kind, unit.path)
  return examples
}

/** `| kind | file | factory | declares | example |` rows of the written metadata kinds. */
function kindRows(project: IProject): string[] {
  /** Example path per unit kind. */
  const examples = examplesByKind(project)
  /** First page path: the example of the `page` kind. */
  const firstPage = project.pages[0]?.path
  /** Table rows. */
  const rows = [
    '| Kind | File | Factory | Declares | Example in this project |',
    '|---|---|---|---|---|'
  ]
  for (const entry of METADATA_TAXONOMY) {
    if (!WRITTEN_GROUPS.has(entry.group)) continue
    /** Example path of this kind. */
    const example = entry.id === 'page' ? firstPage : examples.get(entry.id)
    rows.push(
      `| ${entry.id} | \`${entry.location}${entry.group === 'authored' ? '<id>.ts(x)' : ''}\` | ${entry.factory === undefined ? '-' : `\`${entry.factory}\``} | ${entry.summary} | ${example === undefined ? '-' : `\`${example}\``} |`
    )
  }
  return rows
}

/** Property names of a JSON Schema object node, as inline code joined by commas. */
function propertyList(schema: unknown): string {
  /** Declared properties. */
  const properties = (schema as { readonly properties?: Readonly<Record<string, unknown>> })
    .properties
  return Object.keys(properties ?? {})
    .filter((name) => !name.startsWith('$'))
    .map((name) => `\`${name}\``)
    .join(', ')
}

/** One line per binding form: its required keys, e.g. `{ "store", "select" }`. */
function bindingForms(defs: Readonly<Record<string, unknown>>): string[] {
  /** Binding alternatives. */
  const forms = (defs.Binding as { readonly oneOf?: readonly { readonly required?: string[] }[] })
    .oneOf
  /** Lines. */
  const lines: string[] = []
  for (const form of forms ?? [])
    lines.push(`  - \`{ ${(form.required ?? []).map((key) => `"${key}"`).join(', ')} }\``)
  return lines
}

/** One line per node vocabulary of the taxonomy (layers, event steps, modifiers, event sources). */
function vocabularyLines(): string[] {
  /** Lines. */
  const lines: string[] = []
  for (const entry of METADATA_TAXONOMY)
    if (entry.group === 'node-vocabulary')
      lines.push(`  - **${entry.id}** (\`${entry.location}\`): ${entry.summary}`)
  return lines
}

/** The page JSON section: page fields, node fields, binding forms, text keys and the schema. */
function pageSection(project: IProject): string[] {
  /** Page schema of this project. */
  const schema = generatePageJsonSchema(project)
  /** Shared definitions of the schema. */
  const defs = schema.$defs as Readonly<Record<string, unknown>>
  /** First page path. */
  const firstPage = project.pages[0]?.path
  return [
    '## Page JSON',
    '',
    'A page is a JSON file in `pages/*.json` holding a tree of nodes; it never holds code.',
    '',
    `- **Page fields:** ${propertyList(schema)}. \`id\` and \`root\` are required.`,
    `- **Node fields:** ${propertyList(defs.PageNode)}. Each node needs an \`id\` unique in the page; \`part\` names a part, \`props\` holds literal values and \`{ "$t" }\` text keys, \`bind\` maps a prop to a binding, \`on\` maps an event to steps.`,
    '- **Events:** `"on": { "press": { "steps": [{ "effect": "<effect-id>", "args": { … } }] } }`; a step is one of the event steps below.',
    '- **Node vocabularies:**',
    ...vocabularyLines(),
    '- **Binding forms** (required keys):',
    ...bindingForms(defs),
    '- **Text:** set a user-facing prop in `props` to `{ "$t": "<ns>:<key>" }`, e.g. `"props": { "text": { "$t": "orders:title" } }`, and declare the key in `messages/<ns>.ts` with `zh` and `en` values.',
    '- **Schema:** the exact schema with this project’s part, store and effect ids is the MCP resource `partom://page-schema` (also `partom types`).',
    ...(firstPage === undefined ? [] : [`- **Example:** \`${firstPage}\`.`]),
    ''
  ]
}

/**
 * Text of `references/authoring.md` for `project`: kinds and files, page JSON, the enforced rules
 * and the editing workflow. Linear in units and schema fields; equal projects give equal text.
 */
export function renderAuthoringReference(project: IProject): string {
  return [
    '# Writing metadata',
    '',
    'How to add or change the metadata of this project. Read a unit’s contract in the per-kind references first; write through the MCP editing tools where one fits.',
    '',
    '## Where each kind lives',
    '',
    'An authored unit is one file whose default export is its factory call, e.g. `export default defineStore({ … })`. The file name (or folder name with `index.ts(x)`) is the unit id.',
    '',
    ...kindRows(project),
    '',
    ...pageSection(project),
    '## Rules `partom check` enforces',
    '',
    'Without `strictMetadata: true` in `part.config.ts` only `PART_FETCHES` and `MESSAGE_KEY_MISSING` run; write as if all apply.',
    '',
    ...AUTHORING_RULES.map((rule) => `- \`${rule.code}\`: ${rule.text}`),
    '',
    '## Workflow',
    '',
    '1. New unit: `create_unit` with `dryRun: true`, read the diff and findings, then run it again without `dryRun`.',
    '2. Change a node or unit: `edit_node` or `edit_unit_config` the same way; rename with `rename`, remove with `remove_unit`.',
    '3. Write files by hand only where no tool fits, then run `project_check` (or `partom check --types`) and fix every finding.',
    ''
  ].join('\n')
}
