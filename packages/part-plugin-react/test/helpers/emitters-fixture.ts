/**
 * Shared temp-project fixture for the `emitters-*` tests: writes a small metadata project, scans
 * it, registers optional test plugins, and returns the React target's generated files in memory.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect } from 'vitest'
import {
  buildGraph,
  registerPlugin,
  scanProject,
  type IMutablePluginRegistry,
  type IPartPlugin,
  type IStoreEmitter
} from '@migaia/part-host'
import { reactTarget } from '../../src/index.ts'

/** Temporary project roots created by `createFixtureRoot`, removed by `removeFixtureRoots`. */
const fixtureRoots: string[] = []

/** Generated files of one emit run, addressed by path relative to the output directory. */
export type IEmittedFiles = {
  /** Returns one generated file's text, failing loudly when the file was not emitted. */
  readonly file: (rel: string) => string
  /** All generated paths relative to the output directory. */
  readonly paths: readonly string[]
}

/** Creates an empty temp project root with `part.project.json`. */
export function createFixtureRoot(): string {
  /** New temp project root. */
  const root = mkdtempSync(join(tmpdir(), 'tianshu-emitters-'))
  fixtureRoots.push(root)
  put(root, 'part.project.json', JSON.stringify({ org: 'acme', project: 'emitters' }))
  return root
}

/** Removes every temp root created since the last call (used in `afterEach`). */
export function removeFixtureRoots(): void {
  for (const dir of fixtureRoots.splice(0)) rmSync(dir, { recursive: true, force: true })
}

/** Writes one project-relative file, creating parent directories. */
export function put(root: string, rel: string, text: string): void {
  mkdirSync(join(root, dirname(rel)), { recursive: true })
  writeFileSync(join(root, rel), text)
}

/** Writes a part `parts/<id>/index.tsx` rendering its children with the declared events. */
export function putPart(
  root: string,
  id: string,
  component: string,
  events: readonly string[] = []
): void {
  put(
    root,
    `parts/${id}/index.tsx`,
    `import { definePart } from '@migaia/part-host'
export default definePart({ component: '${component}', props: {}, events: ${JSON.stringify(events)}, container: true })
export function ${component}(props: any) { return props.children ?? null }
`
  )
}

/** Writes a page JSON file `pages/<id>.json`. */
export function putPage(root: string, page: Readonly<Record<string, unknown>>): void {
  put(root, `pages/${String(page.id)}.json`, JSON.stringify(page))
}

/** Writes a unit module `<dir>/<id>.ts` with a default `define*` export plus extra source. */
export function putUnit(
  root: string,
  dir: string,
  id: string,
  define: string,
  config: string,
  extra = ''
): void {
  put(
    root,
    `${dir}/${id}.ts`,
    `import { ${define} } from '@migaia/part-host'\nexport default ${define}(${config})\n${extra}\n`
  )
}

/**
 * Builds a store emitter that writes recognizable tokens into generated code; `full` adds the
 * optional patch/dispatch/get-state hooks.
 */
export function fakeStoreEmitter(name: string, full: boolean): IStoreEmitter {
  /** Required hooks shared by both variants. */
  const base: IStoreEmitter = {
    name,
    emitWiring: (ctx) => {
      ctx.body.push(`export const store_${ctx.sid} = ${name}Create()`)
    },
    emitSelect: (args) => `${name}Select(${args.storeExpr}, ${args.selectorExpr})`,
    emitSetField: (args) => `${name}Set(${args.storeExpr}, '${args.field}', ${args.valueExpr})`,
    emitEffectHandle: (args) => `${name}Handle(${args.storeExpr})`
  }
  if (!full) return base
  return {
    ...base,
    emitPatch: (args) => `${name}Patch(${args.storeExpr}, ${args.opsExpr})`,
    emitDispatch: (args) =>
      `${name}Dispatch(${args.storeExpr}, '${args.actionType}', ${args.payloadExpr ?? 'none'})`,
    emitGetState: (args) => `${name}GetState(${args.storeExpr})`
  }
}

/** Scans `root`, registers `plugins`, and emits the React target in memory. */
export async function emitFixture(
  root: string,
  options: { readonly dev?: boolean; readonly plugins?: readonly IPartPlugin[] } = {}
): Promise<IEmittedFiles> {
  /** Scanned project with its mutable plugin registry. */
  const project = await scanProject(root)
  for (const plugin of options.plugins ?? []) {
    registerPlugin(project.pluginRegistry as IMutablePluginRegistry, plugin)
  }
  /** Output directory the generated paths are relative to. */
  const outDir = join(root, '.generated')
  /** Generated files keyed by absolute path. */
  const files = reactTarget.emit(project, buildGraph(project), {
    outDir,
    dev: options.dev ?? false
  })
  /** Relative path -> text lookup of the generated files. */
  const byRel = new Map<string, string>()
  for (const [path, text] of files) {
    byRel.set(path.startsWith(`${outDir}/`) ? path.slice(outDir.length + 1) : path, text)
  }
  return {
    paths: [...byRel.keys()],
    file: (rel) => {
      /** Text of the requested generated file. */
      const text = byRel.get(rel)
      expect(text, rel).toBeTypeOf('string')
      return text ?? ''
    }
  }
}

/** Returns the generated `Node_<id>` component block (from its declaration to its closing `})`). */
export function nodeBlock(source: string, nodeId: string): string {
  /** Generated component identifier of the node. */
  const name = `Node_${nodeId.replace(/[^a-zA-Z0-9]/g, '_')}`
  /** Offset of the node component declaration (dev output suffixes the name with a hash). */
  const start = source.search(new RegExp(`const ${name}(_h\\w+)? = memo\\(`))
  expect(start, name).toBeGreaterThanOrEqual(0)
  /** Offset of the component's closing line. */
  const end = source.indexOf('\n})', start)
  return source.slice(start, end)
}
