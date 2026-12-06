import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** App directory. */
export const APP = join(import.meta.dirname, '..')
/** A running catalog with its data directory. */
export type ICatalog = {
  readonly url: string
  readonly data: string
  readonly child: ChildProcess
  stop(): Promise<void>
}

/** Starts `bun src/main.ts serve` on a random port and waits for its `{ url }` line. */
export async function startCatalog(
  extra: string[] = [],
  data = mkdtempSync(join(tmpdir(), 'catalog-'))
): Promise<ICatalog> {
  /** Server process. */
  const child = spawn(
    'bun',
    [
      join(APP, 'src', 'main.ts'),
      'serve',
      '--data',
      data,
      '--port',
      '0',
      ...(extra.includes('--app-origin') ? [] : ['--app-origin', 'console=http://localhost:5176']),
      ...extra
    ],
    {
      stdio: ['ignore', 'pipe', 'pipe']
    }
  )
  /** First stdout line. */
  const url = await new Promise<string>((resolve, reject) => {
    child.stdout?.once('data', (chunk: Buffer) =>
      resolve((JSON.parse(chunk.toString().split('\n')[0] as string) as { url: string }).url)
    )
    child.once('exit', (code) => reject(new Error(`catalog exited ${code}`)))
  })
  return {
    url,
    data,
    child,
    stop: async () => {
      child.kill('SIGTERM')
      await new Promise((resolve) => child.once('exit', resolve))
    }
  }
}

/** Removes a data directory. */
export function removeData(catalog: ICatalog): void {
  rmSync(catalog.data, { recursive: true, force: true })
}
