/**
 * Shared fixture for flow and Feature provider tests: a temp project with one `box` part and a home
 * page, plus the files each test supplies (flows, derives, effects, local plugins).
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

/** Temp project roots created by `flowProject`. */
const roots: string[] = []

/** Removes every project root created since the last call. */
export function cleanupFlowProjects(): void {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
}

/**
 * Local plugin directory files providing the Features `names` from `plugins/<plugin>/features.ts`
 * (each exported under its own name).
 */
export function featurePlugin(plugin: string, names: readonly string[]): Record<string, string> {
  /** `features` record entries of the plugin entry. */
  const entries: string[] = []
  /** Exports of the runtime module. */
  const exports: string[] = []
  for (const name of names) {
    entries.push(
      `${JSON.stringify(name)}: { modulePath: join(import.meta.dirname, 'features.ts'), exportName: ${JSON.stringify(name)} }`
    )
    exports.push(`export const ${name} = { name: ${JSON.stringify(name)} }`)
  }
  return {
    [`plugins/${plugin}/plugin.json`]: JSON.stringify({ name: plugin, entry: './plugin.mjs' }),
    [`plugins/${plugin}/plugin.mjs`]: `import { join } from 'node:path'\nexport default { name: ${JSON.stringify(plugin)}, features: { ${entries.join(', ')} } }\n`,
    [`plugins/${plugin}/features.ts`]: `${exports.join('\n')}\n`
  }
}

/**
 * Creates a project with `plugins` (relative plugin directories) in its config and `files`
 * (relative path to text) added to the base project.
 */
export function flowProject(
  files: Readonly<Record<string, string>>,
  plugins: readonly string[] = []
): string {
  /** Fresh project root. */
  const root = mkdtempSync(join(tmpdir(), 'part-flow-'))
  roots.push(root)
  /** Project files by relative path. */
  const all: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'flow' }),
    'part.config.ts': `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ${JSON.stringify(plugins)} })\n`,
    'parts/box/index.tsx': `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: {}, events: [], container: true })\nexport function Box() { return null }\n`,
    'pages/home.json': JSON.stringify({
      id: 'home',
      route: '/',
      root: { id: 'home-root', part: 'box' }
    }),
    ...files
  }
  for (const [rel, text] of Object.entries(all)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  return root
}

/** Source of `flows/<id>.ts` defining a flow with `config` (object literal source). */
export function flowSource(config: string): string {
  return `import { defineFlow } from '@migaia/part-host'\nexport default defineFlow(${config})\n`
}

/** Source of `derives/<id>.ts` defining a derive that returns true. */
export const DERIVE_SOURCE = `import { defineDerive } from '@migaia/part-host'\nexport default defineDerive({ reads: [], compute: 'always' })\nexport function always(): boolean { return true }\n`

/** Refund approval flow: submit, approve when the derive says so, execute, notify. */
export const REFUND_FLOW = `{
  start: 'submit',
  steps: {
    submit: { features: ['refunds'], next: [{ to: 'approve', when: 'needs-approval' }, { to: 'execute' }] },
    approve: { features: ['approval'], next: [{ to: 'execute' }] },
    execute: { features: ['refunds', 'notify'], next: [{ to: 'notify' }] },
    notify: {}
  }
}`
