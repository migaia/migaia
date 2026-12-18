/**
 * The console adds an idempotency key to exactly the commands whose contract requires one: a
 * command missing from its list is refused by the service, and a key on any other command is an
 * input the service does not accept.
 */
import { Commands } from '@migaia/part-contract/commands'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { IDEMPOTENT_COMMANDS } from '../metadata/helpers/request-keys.ts'

/** Contract definitions by command name. */
const DEFINITIONS = Commands as Readonly<
  Record<string, { readonly kind: string; readonly idempotency: string }>
>

/** Whether contract command `name` is a write that needs an idempotency key. */
function isKeyed(name: string): boolean {
  return DEFINITIONS[name]?.kind === 'write' && DEFINITIONS[name]?.idempotency === 'key'
}

/** Text of every console source file under `dir`. */
function sources(dir: string): string[] {
  /** Texts collected. */
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    /** Entry path. */
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) out.push(...sources(path))
    else if (/\.(ts|json)$/.test(entry)) out.push(readFileSync(path, 'utf8'))
  }
  return out
}

describe('idempotency keys', () => {
  it('lists only keyed writes, and every keyed write the console sends', () => {
    expect([...IDEMPOTENT_COMMANDS].filter((name) => !isKeyed(name))).toEqual([])
    /** Contract command names named anywhere in the console sources. */
    const named = new Set(
      sources(new URL('../metadata', import.meta.url).pathname)
        .flatMap((text) => text.match(/[a-z]+\.[A-Za-z]+/g) ?? [])
        .filter((name) => Object.hasOwn(DEFINITIONS, name))
    )
    expect([...named].filter((name) => isKeyed(name) && !IDEMPOTENT_COMMANDS.has(name))).toEqual([])
  })
})
