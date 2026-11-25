import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { APP } from './support.ts'

/** Temporary directories to remove after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Creates a temporary directory cleaned up after the test. */
function makeTempDir(prefix: string): string {
  /** Created directory path. */
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

describe('catalog CLI serve options', () => {
  it('parses --dev before --app-origin when starting the CLI server', async () => {
    /** Temporary data directory. */
    const data = makeTempDir('catalog-dev-serve-')
    /** Spawned server process with --dev directly before --app-origin. */
    const proc = Bun.spawn(
      [
        'bun',
        join(APP, 'src', 'main.ts'),
        'serve',
        '--data',
        data,
        '--port',
        '0',
        '--dev',
        '--app-origin',
        'console=http://localhost:5176'
      ],
      { stdout: 'pipe', stderr: 'pipe' }
    )
    try {
      /** First line printed to stdout on successful bind. */
      const reader = proc.stdout.getReader()
      const first = await reader.read()
      reader.releaseLock()
      const line = first.value ? new TextDecoder().decode(first.value) : ''
      expect(line).toContain('"url"')
    } finally {
      proc.kill()
      await proc.exited
    }
  })
})
