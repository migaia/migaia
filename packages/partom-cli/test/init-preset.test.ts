import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, checkProject, HostErrorCode, scanProject } from '@migaia/part-host'
import { main } from '../src/cli.ts'
import { loadPresetSpec } from '../src/presets/blocks.ts'
import { diffPresetAgainstDir } from '../src/presets/diff.ts'
import { initProjectFromPreset, PRESET_LOCK_FILENAME } from '../src/presets/init.ts'

/** Temp directories cleaned up after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Creates a temp parent directory tracked for cleanup. */
function makeTempParent(prefix: string): string {
  /** Created parent directory path. */
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

describe('Preset project scaffolding (init, rollback on failure, and 3-way preset diff)', () => {
  it('scaffolds all 9 blocks matching preset parameters, initializes git, and passes project check', async () => {
    /** Temporary parent directory outside workspace. */
    const parent = makeTempParent('partom-init-preset-')
    /** Brand-new project directory created by `partom init`. */
    const targetDir = join(parent, 'my-admin')

    /** CLI exit code for `partom init --preset ecommerce-admin <dir>`. */
    const code = await main(['init', '--preset', 'ecommerce-admin', targetDir])
    expect(code).toBe(0)

    // Verify all 9 configuration blocks emitted expected files matching `ecommerce-admin` preset.
    expect(existsSync(join(targetDir, 'vite.config.ts'))).toBe(true)
    expect(existsSync(join(targetDir, 'tsconfig.json'))).toBe(true)
    expect(existsSync(join(targetDir, '.oxlintrc.json'))).toBe(true)
    expect(existsSync(join(targetDir, '.oxfmtrc.json'))).toBe(true)
    expect(existsSync(join(targetDir, 'bunfig.toml'))).toBe(true)
    expect(existsSync(join(targetDir, 'package.json'))).toBe(true)
    expect(existsSync(join(targetDir, '.gitignore'))).toBe(true)
    expect(existsSync(join(targetDir, 'components.json'))).toBe(true)
    expect(existsSync(join(targetDir, 'src', 'index.css'))).toBe(true)
    expect(existsSync(join(targetDir, 'part.config.ts'))).toBe(true)
    expect(existsSync(join(targetDir, PRESET_LOCK_FILENAME))).toBe(true)

    /** Rendered `components.json` matching shadcn block. */
    const componentsJson = JSON.parse(readFileSync(join(targetDir, 'components.json'), 'utf8')) as {
      style: string
      iconLibrary: string
      tailwind: { baseColor: string }
    }
    expect(componentsJson.style).toBe('new-york')
    expect(componentsJson.iconLibrary).toBe('lucide')
    expect(componentsJson.tailwind.baseColor).toBe('neutral')

    /** Rendered `src/index.css` matching tailwind block. */
    const cssText = readFileSync(join(targetDir, 'src', 'index.css'), 'utf8')
    expect(cssText).toContain('--radius: 0.5rem;')

    /** Rendered `vite.config.ts` matching vite block. */
    const viteText = readFileSync(join(targetDir, 'vite.config.ts'), 'utf8')
    expect(viteText).toContain('port: 5173')
    expect(viteText).toContain("outDir: 'dist'")

    /** Rendered `tsconfig.json` matching tsconfig block. */
    const tsconfig = JSON.parse(readFileSync(join(targetDir, 'tsconfig.json'), 'utf8')) as {
      compilerOptions: { target: string; jsx: string; strict: boolean }
    }
    expect(tsconfig.compilerOptions.target).toBe('ES2022')
    expect(tsconfig.compilerOptions.jsx).toBe('react-jsx')
    expect(tsconfig.compilerOptions.strict).toBe(true)

    /** Rendered `.oxfmtrc.json` matching oxc block. */
    const oxfmt = JSON.parse(readFileSync(join(targetDir, '.oxfmtrc.json'), 'utf8')) as {
      semi: boolean
      singleQuote: boolean
      printWidth: number
    }
    expect(oxfmt).toEqual({ printWidth: 120, singleQuote: true, semi: false })

    /** Rendered `package.json` matching packageJson block. */
    const pkg = JSON.parse(readFileSync(join(targetDir, 'package.json'), 'utf8')) as {
      name: string
      private: boolean
    }
    expect(pkg.name).toBe('acme-ecommerce-admin')
    expect(pkg.private).toBe(true)

    /** Rendered `part.config.ts` matching partConfig block. */
    const partConfig = readFileSync(join(targetDir, 'part.config.ts'), 'utf8')
    expect(partConfig).toContain('react-router')

    // Git repository initialized with an initial commit on branch `main`.
    expect(existsSync(join(targetDir, '.git'))).toBe(true)
    /** Git commit count in the initialized repo. */
    const gitLog = spawnSync('git', ['rev-list', '--count', 'HEAD'], {
      cwd: targetDir,
      encoding: 'utf8'
    })
    expect(gitLog.status).toBe(0)
    expect(Number(gitLog.stdout.trim())).toBeGreaterThanOrEqual(1)

    // Scaffolded project passes `scanProject` + `buildGraph` + `checkProject`.
    /** Scanned scaffolded project. */
    const project = await scanProject(targetDir)
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])
    expect(checkProject(project).filter((f) => f.level === 'error')).toEqual([])
  })

  it('rolls back the entire target directory and reports the failing step when install fails', () => {
    /** Temporary parent directory outside workspace. */
    const parent = makeTempParent('partom-init-fail-')
    /** Target directory that must not remain on disk after failure. */
    const targetDir = join(parent, 'broken-app')

    /** Caught rollback error thrown by `initProjectFromPreset`. */
    let caught: unknown
    try {
      initProjectFromPreset({
        presetPath: 'ecommerce-admin',
        targetDir,
        failAtStep: 'install'
      })
    } catch (error) {
      caught = error
    }

    expect(caught).toBeInstanceOf(Error)
    expect(caught).toMatchObject({
      source: 'part.host',
      code: HostErrorCode.PRESET_INIT_FAILED
    })
    expect((caught as Error).message).toContain('install')
    // Target directory completely removed (rolled back to pre-init state).
    expect(existsSync(targetDir)).toBe(false)
  })

  it('reports per-file preset diff on upgrade and lists conflicts without overwriting local edits', async () => {
    /** Temporary parent directory outside workspace. */
    const parent = makeTempParent('partom-preset-diff-')
    /** Scaffolded project directory initialized from v1 preset. */
    const targetDir = join(parent, 'upgraded-app')
    initProjectFromPreset({ presetPath: 'ecommerce-admin', targetDir })

    // Create an upgraded v2 preset modifying `vite` (port 5173 -> 4173) and `tsconfig` (ES2022 -> ES2023).
    /** Base preset spec cloned for v2 upgrade. */
    const { spec: baseSpec } = loadPresetSpec('ecommerce-admin')
    /** Upgraded v2 preset file path. */
    const v2Path = join(parent, 'ecommerce-admin-v2.preset.json')
    writeFileSync(
      v2Path,
      JSON.stringify(
        {
          ...baseSpec,
          version: '2.0.0',
          blocks: {
            ...baseSpec.blocks,
            vite: { ...baseSpec.blocks.vite, version: '6.4.0', port: 4173 },
            tsconfig: { ...baseSpec.blocks.tsconfig, version: '5.9.0', target: 'ES2023' }
          }
        },
        null,
        2
      )
    )

    // User locally edits `vite.config.ts` (creating a 3-way conflict) while leaving `tsconfig.json` untouched.
    /** User-modified `vite.config.ts` content that must NOT be overwritten. */
    const localVite = `${readFileSync(join(targetDir, 'vite.config.ts'), 'utf8')}// local custom vite note\n`
    writeFileSync(join(targetDir, 'vite.config.ts'), localVite)

    /** Non-destructive 3-way preset diff result. */
    const diff = diffPresetAgainstDir({ targetDir, presetPath: v2Path })
    expect(diff.fromVersion).toBe('1.0.0')
    expect(diff.toVersion).toBe('2.0.0')

    /** Diff entry for `tsconfig.json` (cleanly upgradable). */
    const tsconfigEntry = diff.entries.find((e) => e.file === 'tsconfig.json')
    expect(tsconfigEntry?.status).toBe('updated')
    expect(tsconfigEntry?.theirs).toContain('ES2023')

    /** Diff entry for `vite.config.ts` (conflict between local edit and preset upgrade). */
    const viteEntry = diff.entries.find((e) => e.file === 'vite.config.ts')
    expect(viteEntry?.status).toBe('conflict')
    expect(viteEntry?.ours).toContain('local custom vite note')
    expect(viteEntry?.theirs).toContain('port: 4173')

    // CLI `partom preset diff <dir> --preset <v2Path>` succeeds without modifying local files.
    expect(await main(['preset', 'diff', targetDir, '--preset', v2Path])).toBe(0)
    expect(readFileSync(join(targetDir, 'vite.config.ts'), 'utf8')).toBe(localVite)
  })
})
