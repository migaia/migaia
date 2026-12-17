/**
 * Project path aliases: `compilerOptions.paths` of the project's own `tsconfig.json`, resolved
 * against `compilerOptions.baseUrl` (the tsconfig folder by default). Patterns are exact (`@lib`)
 * or end in one `*` (`@/*`); the first target of each entry is used and the longest matching
 * wildcard prefix wins. A missing tsconfig or one without `paths` gives no aliases; invalid JSON is
 * a coded error.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkSourceStructure } from '../src/check-structure.ts'
import { HostErrorCode } from '../src/error-code.ts'
import {
  projectAliasEntries,
  projectViteAliases,
  readProjectAliases,
  resolveProjectAlias
} from '../src/project-aliases.ts'

/** Temporary roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Fresh folder holding `files` (relative path to text). */
function folder(files: Readonly<Record<string, string>>): string {
  /** Created root. */
  const root = mkdtempSync(join(tmpdir(), 'part-aliases-'))
  roots.push(root)
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text, 'utf8')
  }
  return root
}

/** `tsconfig.json` text with `paths` and an optional `baseUrl`. */
function tsconfig(paths: Readonly<Record<string, readonly string[]>>, baseUrl?: string): string {
  return JSON.stringify({
    compilerOptions: { ...(baseUrl === undefined ? {} : { baseUrl }), paths }
  })
}

/** Applies the first entry of `entries` matching `spec`, the way Vite applies `resolve.alias`. */
function applyVite(
  entries: readonly { readonly find: string | RegExp; readonly replacement: string }[],
  spec: string
): string | undefined {
  /** Matching entry. */
  const hit = entries.find((entry) => (entry.find as RegExp).test(spec))
  return hit === undefined ? undefined : spec.replace(hit.find, hit.replacement)
}

describe('readProjectAliases', () => {
  it('maps wildcard and exact patterns against the tsconfig folder', () => {
    /** Project with two aliases. */
    const root = folder({
      'tsconfig.json': tsconfig({ '@/*': ['./*'], '@lib': ['./lib/index.ts', './other.ts'] })
    })
    /** Read aliases. */
    const aliases = readProjectAliases(root)
    expect(resolveProjectAlias(aliases, '@/helpers/x.ts')).toBe(join(root, 'helpers/x.ts'))
    expect(resolveProjectAlias(aliases, '@lib')).toBe(join(root, 'lib/index.ts'))
    expect(resolveProjectAlias(aliases, '@lib/deep')).toBeUndefined()
    expect(resolveProjectAlias(aliases, 'react')).toBeUndefined()
    expect(resolveProjectAlias(aliases, './local.ts')).toBeUndefined()
  })

  it('resolves against baseUrl and picks the longest wildcard prefix', () => {
    /** Project whose aliases resolve from `src`. */
    const root = folder({
      'tsconfig.json': tsconfig({ '@/*': ['./*'], '@/ui/*': ['./components/ui/*.tsx'] }, './src')
    })
    /** Read aliases. */
    const aliases = readProjectAliases(root)
    expect(resolveProjectAlias(aliases, '@/a/b.ts')).toBe(join(root, 'src/a/b.ts'))
    expect(resolveProjectAlias(aliases, '@/ui/button')).toBe(
      join(root, 'src/components/ui/button.tsx')
    )
    expect(projectAliasEntries(aliases).map((entry) => entry.pattern)).toEqual(['@/ui/*', '@/*'])
  })

  it('gives no aliases without a tsconfig or without paths', () => {
    expect(resolveProjectAlias(readProjectAliases(folder({})), '@/x.ts')).toBeUndefined()
    /** Project whose tsconfig has no paths. */
    const bare = folder({ 'tsconfig.json': JSON.stringify({ compilerOptions: { strict: true } }) })
    expect(projectAliasEntries(readProjectAliases(bare))).toEqual([])
    expect(resolveProjectAlias(undefined, '@/x.ts')).toBeUndefined()
  })

  it('throws PROJECT_TSCONFIG_INVALID on a tsconfig that is not JSON', () => {
    /** Project with a broken tsconfig. */
    const root = folder({ 'tsconfig.json': '{ "compilerOptions": ' })
    expect(() => readProjectAliases(root)).toThrow(
      expect.objectContaining({ code: HostErrorCode.PROJECT_TSCONFIG_INVALID })
    )
  })

  it('builds Vite alias entries matching the same files', () => {
    /** Project with a wildcard and an exact alias. */
    const root = folder({
      'tsconfig.json': tsconfig({ '@/*': ['./*'], '@lib': ['./lib/index.ts'] })
    })
    /** Vite entries. */
    const entries = projectViteAliases(readProjectAliases(root))
    expect(applyVite(entries, '@/helpers/x.ts')).toBe(join(root, 'helpers/x.ts'))
    expect(applyVite(entries, '@lib')).toBe(join(root, 'lib/index.ts'))
    expect(applyVite(entries, '@lib/other')).toBeUndefined()
  })
})

describe('framework import boundary with aliases', () => {
  it('follows an alias into framework/ and rejects one leaving it', () => {
    /** Workspace with framework files importing through aliases. */
    const root = folder({
      'tsconfig.json': tsconfig({ '~fw/*': ['./framework/*'], '~out/*': ['./outside/*'] }),
      'framework/a.ts': `import { b } from '~fw/b.ts'\nimport { c } from '~out/c.ts'\nexport const a = [b, c]\n`,
      'framework/b.ts': 'export const b = 1\n',
      'outside/c.ts': 'export const c = 1\n'
    })
    /** Boundary findings. */
    const findings = checkSourceStructure([join(root, 'framework')], root, readProjectAliases(root))
    /** Messages of the forbidden imports. */
    const messages = findings
      .filter((finding) => finding.message.includes(HostErrorCode.FRAMEWORK_IMPORT_FORBIDDEN))
      .map((finding) => finding.message)
    expect(messages.some((message) => message.includes('~out/c.ts'))).toBe(true)
    expect(messages.some((message) => message.includes('~fw/b.ts'))).toBe(false)
  })
})
