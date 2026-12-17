/**
 * `ejectProject` turns a project into a plain React + Vite project: production generated code in
 * `src/.generated` with the project types, the project's own reachable source kept unchanged, the
 * blueprint files dropped, compiled styles, an entry, a dependency list with resolved versions and
 * build configuration. The generated pages equal a production generation of the original project,
 * the output is deterministic, a non-empty output directory is refused, and a relative import
 * leaving the output fails and removes what was written.
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { IGenerateTarget } from '../src/emit/index.ts'
import { buildGraph, ejectProject, generate, HostErrorCode, scanProject } from '../src/index.ts'

/** Workspace root (three levels above this file). */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** React generation target, loaded from the built plugin. */
let reactTarget: IGenerateTarget

beforeAll(async () => {
  /** Built plugin module. */
  const mod = (await import(
    pathToFileURL(join(REPO_ROOT, 'packages/part-plugin-react/dist/index.js')).href
  )) as { readonly reactTarget: IGenerateTarget }
  reactTarget = mod.reactTarget
})

/** Temporary directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Fresh temporary directory. */
function tempDir(prefix: string): string {
  /** Created directory. */
  const dir = mkdtempSync(join(tmpdir(), prefix))
  temps.push(dir)
  return dir
}

/** Writes `text` at `rel` under `root`, creating parent directories. */
function put(root: string, rel: string, text: string): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true })
  writeFileSync(join(root, rel), text, 'utf8')
}

/** Source of the effect file, kept to check it survives unchanged. */
const EFFECT = `import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
export async function bump(ctx: IProjectEffectContext<'bump'>) {
  ctx.stores.counter.update((s) => ({ ...s, heading: s.heading + '!' }))
}
export default defineEffect({ run: 'bump', writes: ['counter'] })
`

/** Source of the part file, kept to check it survives unchanged. */
const PART = `import { definePart } from '@migaia/part-host'
export default definePart({ component: 'HeroCard', props: { heading: 'string' }, events: ['press'] })
export function HeroCard(props: { readonly heading?: string; readonly onPress?: () => void }) {
  return <section className="flex flex-col gap-4 p-6" onClick={props.onPress}>{props.heading}</section>
}
`

/** Project with a store, a part, an effect, a page and a file nothing imports. */
function project(extra: Readonly<Record<string, string>> = {}): string {
  /** Project root. */
  const root = tempDir('tianshu-eject-src-')
  /** Files by relative path. */
  const files: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'board' }),
    'stores/counter.ts': `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { heading: 'Hello' }\n`,
    'parts/hero-card/index.tsx': PART,
    'effects/bump.ts': EFFECT,
    'lib/unused.ts': `export const unused = 1\n`,
    'pages/home.json': JSON.stringify({
      id: 'home',
      route: '/',
      root: {
        id: 'hero',
        part: 'hero-card',
        bind: { heading: { store: 'counter', select: 'heading' } },
        on: { press: { steps: [{ effect: 'bump' }] } }
      }
    }),
    ...extra
  }
  for (const [rel, text] of Object.entries(files)) put(root, rel, text)
  return root
}

/** Every file under `dir` as POSIX paths relative to it. */
function listFiles(dir: string): string[] {
  return (readdirSync(dir, { recursive: true }) as string[])
    .filter((rel) => statSync(join(dir, rel)).isFile())
    .map((rel) => rel.split('\\').join('/'))
    .sort()
}

/** Relative import specifiers of a module text. */
function relativeImports(text: string): string[] {
  return [...text.matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)].map(
    (match) => match[1] as string
  )
}

describe('ejectProject', () => {
  it('writes a plain project with kept source, no blueprint and resolved dependencies', async () => {
    /** Project root. */
    const root = project()
    /** Output directory (not created yet). */
    const out = join(tempDir('tianshu-eject-out-'), 'app')
    /** Eject result. */
    const result = await ejectProject({ projectDir: root, outDir: out, target: reactTarget })
    /** Files written. */
    const files = listFiles(out)
    for (const rel of [
      'package.json',
      'tsconfig.json',
      'vite.config.ts',
      'index.html',
      'src/main.tsx',
      'src/app.css',
      'src/.generated/app.tsx',
      'src/.generated/project-types.d.ts',
      'src/stores/counter.ts',
      'src/parts/hero-card/index.tsx',
      'src/effects/bump.ts'
    ])
      expect(files).toContain(rel)
    for (const rel of [
      'src/pages/home.json',
      'src/part.project.json',
      'src/part.config.ts',
      'src/lib/unused.ts'
    ])
      expect(files).not.toContain(rel)
    expect(readFileSync(join(out, 'src/effects/bump.ts'), 'utf8')).toBe(EFFECT)
    expect(readFileSync(join(out, 'src/parts/hero-card/index.tsx'), 'utf8')).toBe(PART)
    expect(readFileSync(join(out, 'src/app.css'), 'utf8')).toContain('.gap-4')
    /** Written manifest. */
    const manifest = JSON.parse(readFileSync(join(out, 'package.json'), 'utf8')) as {
      readonly dependencies: Record<string, string>
      readonly devDependencies: Record<string, string>
      readonly scripts: Record<string, string>
    }
    expect(manifest.dependencies).toEqual(result.dependencies)
    expect(manifest.dependencies.react).toMatch(/^\d+\.\d+\.\d+/)
    expect(manifest.dependencies['@migaia/part-runtime']).toMatch(/^\d+\.\d+\.\d+/)
    expect(Object.keys(manifest.devDependencies).sort()).toEqual(['typescript', 'vite'])
    expect(manifest.scripts.build).toContain('vite build')
    for (const rel of files.filter((file) => /\.(?:ts|tsx)$/.test(file))) {
      /** Module text. */
      const text = readFileSync(join(out, rel), 'utf8')
      for (const spec of relativeImports(text)) {
        /** Imported file. */
        const target = resolve(dirname(join(out, rel)), spec)
        expect(relative(out, target).startsWith('..'), `${rel} -> ${spec}`).toBe(false)
        expect(existsSync(target), `${rel} -> ${spec}`).toBe(true)
      }
    }
  })

  it('generates the same page modules as the original project, and the same files twice', async () => {
    /** Project root. */
    const root = project()
    /** Two outputs. */
    const first = join(tempDir('tianshu-eject-a-'), 'app')
    const second = join(tempDir('tianshu-eject-b-'), 'app')
    await ejectProject({ projectDir: root, outDir: first, target: reactTarget })
    await ejectProject({ projectDir: root, outDir: second, target: reactTarget })
    /** Production generation of the original project. */
    const original = join(root, '.generated')
    /** Scanned original. */
    const scanned = await scanProject(root)
    generate(scanned, buildGraph(scanned), { outDir: original, dev: false }, reactTarget)
    expect(readFileSync(join(first, 'src/.generated/pages/home.tsx'), 'utf8')).toBe(
      readFileSync(join(original, 'pages/home.tsx'), 'utf8')
    )
    expect(listFiles(first)).toEqual(listFiles(second))
    for (const rel of listFiles(first))
      expect(readFileSync(join(second, rel), 'utf8'), rel).toBe(
        readFileSync(join(first, rel), 'utf8')
      )
  })

  it('keeps declaration files nobody imports, such as global types', async () => {
    /** Project with a global declaration file. */
    const root = project({ 'env.d.ts': `declare const APP_FLAG: boolean\n` })
    /** Output directory. */
    const out = join(tempDir('tianshu-eject-dts-'), 'app')
    await ejectProject({ projectDir: root, outDir: out, target: reactTarget })
    expect(readFileSync(join(out, 'src/env.d.ts'), 'utf8')).toBe(
      `declare const APP_FLAG: boolean\n`
    )
  })

  it('refuses a non-empty output directory and leaves it unchanged', async () => {
    /** Output with a file in it. */
    const out = tempDir('tianshu-eject-busy-')
    put(out, 'keep.txt', 'mine')
    await expect(
      ejectProject({ projectDir: project(), outDir: out, target: reactTarget })
    ).rejects.toMatchObject({ code: HostErrorCode.EJECT_OUT_NOT_EMPTY })
    expect(listFiles(out)).toEqual(['keep.txt'])
  })

  it('fails on a relative import leaving the output and removes what it wrote', async () => {
    /** Directory beside the project holding the imported file. */
    const shared = tempDir('tianshu-eject-shared-')
    put(shared, 'tone.ts', `export type ITone = { readonly heading: string }\n`)
    /** Project whose store imports a type from the outside file. */
    const root = project({
      'stores/counter.ts': `import { defineStore } from '@migaia/part-host'\nimport type { ITone } from '../../${basename(shared)}/tone.ts'\nexport default defineStore({ initial: 'initial' })\nexport const initial: ITone = { heading: 'calm' }\n`
    })
    /** Output directory. */
    const out = join(tempDir('tianshu-eject-out-'), 'app')
    /** Thrown error. */
    const error = await ejectProject({ projectDir: root, outDir: out, target: reactTarget }).catch(
      (thrown: unknown) => thrown
    )
    expect(error).toMatchObject({ code: HostErrorCode.EJECT_IMPORT_OUTSIDE })
    expect(String((error as Error).message)).toContain('tone.ts')
    expect(existsSync(out)).toBe(false)
  })

  it('finds the React version for a project whose pages bind no store', async () => {
    /** Project with one static part and no store, so no platform runtime is imported. */
    const root = tempDir('tianshu-eject-plain-')
    put(root, 'part.project.json', JSON.stringify({ org: 'acme', project: 'plain' }))
    put(root, 'parts/hero-card/index.tsx', PART)
    put(
      root,
      'pages/home.json',
      JSON.stringify({
        id: 'home',
        route: '/',
        root: { id: 'hero', part: 'hero-card', props: { heading: 'Hi' } }
      })
    )
    /** Output directory. */
    const out = join(tempDir('tianshu-eject-out-'), 'app')
    /** Eject result. */
    const result = await ejectProject({ projectDir: root, outDir: out, target: reactTarget })
    expect(result.dependencies.react).toMatch(/^\d+\.\d+\.\d+/)
    expect(result.dependencies['react-dom']).toMatch(/^\d+\.\d+\.\d+/)
  })

  it('fails a project with problems before creating the output', async () => {
    /** Project whose page names a missing part. */
    const root = project({
      'pages/home.json': JSON.stringify({ id: 'home', route: '/', root: { id: 'x', part: 'nope' } })
    })
    /** Output directory. */
    const out = join(tempDir('tianshu-eject-out-'), 'app')
    await expect(
      ejectProject({ projectDir: root, outDir: out, target: reactTarget })
    ).rejects.toMatchObject({ code: HostErrorCode.METADATA_PROBLEMS })
    expect(existsSync(out)).toBe(false)
  })
})
