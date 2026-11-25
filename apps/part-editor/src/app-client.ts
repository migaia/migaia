/** The 5174 app client credential: `PART_APP_CLIENT` first, then `--app-client-file`. */
import { readFileSync } from 'node:fs'
import { APP_CLIENT_ENV, APP_CLIENT_MISSING } from './text.ts'

/**
 * Reads the credential once at start. The value stays in memory only (never logged or written); a
 * missing credential stops the server before it listens.
 */
export function readAppClient(file: string | undefined): string {
  /** Environment value. */
  const fromEnv = process.env[APP_CLIENT_ENV]?.trim()
  if (fromEnv !== undefined && fromEnv !== '') return fromEnv
  /** File value. */
  const fromFile = file === undefined ? undefined : readFileSync(file, 'utf8').trim()
  if (fromFile === undefined || fromFile === '') throw new Error(APP_CLIENT_MISSING)
  return fromFile
}
