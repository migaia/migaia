import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/** Package root of part-contract. */
const ROOT = join(import.meta.dirname, '..')
/** Static relative import or export specifiers of a source file. */
const SPECIFIER = /(?:import|export)\s[^'"]*?from\s+'(\.[^']+)'/g

/** Every source file reachable from `file` through relative imports, including type imports. */
function importGraph(file: string, seen: Set<string> = new Set()): Set<string> {
  if (seen.has(file)) return seen
  seen.add(file)
  for (const match of readFileSync(file, 'utf8').matchAll(SPECIFIER))
    importGraph(resolve(dirname(file), match[1] as string), seen)
  return seen
}

describe('commands subentry boundary', () => {
  it('keeps the main entry free of commands/ and the doctor index', () => {
    const graph = [...importGraph(join(ROOT, 'src', 'index.ts'))]
    expect(graph.filter((file) => file.includes(join('src', 'commands')))).toEqual([])
    expect(graph).not.toContain(join(ROOT, 'src', 'doctor', 'index.ts'))
  })

  it('exports ./commands from dist and keeps the runtime dependencies', () => {
    const manifest = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
      exports: Record<string, { types: string; default: string }>
      dependencies: Record<string, string>
    }
    expect(manifest.exports['./commands']).toEqual({
      types: './dist/commands/index.d.ts',
      default: './dist/commands/index.js'
    })
    expect(Object.keys(manifest.dependencies).sort()).toEqual([
      '@migaia/utils',
      '@standard-schema/spec'
    ])
  })
})
