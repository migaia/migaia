#!/usr/bin/env bun
/**
 * Command line of the console: `serve --service <url> [--app-client-file <path>] [--port 0]
 * [--dev]`. The app client credential comes from exactly one of `PART_APP_CLIENT` or the file; on
 * success one `{ url }` line is printed.
 */
import { readFileSync } from 'node:fs'
import { ConsoleServer } from './server.ts'
import { APP_CLIENT_ENV, USAGE } from './text.ts'

/** Flags that take a value. */
const VALUE_FLAGS: ReadonlySet<string> = new Set(['--service', '--app-client-file', '--port'])

/** Flags without a value. */
const SWITCH_FLAGS: ReadonlySet<string> = new Set(['--dev'])

/** Parsed arguments: flag values and switches; undefined for any unknown or dangling argument. */
type IArgs = {
  readonly values: ReadonlyMap<string, string>
  readonly switches: ReadonlySet<string>
}

/** Parses the arguments after `serve`; one linear pass. */
function parse(argv: readonly string[]): IArgs | undefined {
  /** Flag values. */
  const values = new Map<string, string>()
  /** Switches present. */
  const switches = new Set<string>()
  for (let index = 0; index < argv.length; index += 1) {
    /** Argument. */
    const arg = argv[index] as string
    if (SWITCH_FLAGS.has(arg)) switches.add(arg)
    else if (VALUE_FLAGS.has(arg) && index + 1 < argv.length && !values.has(arg)) {
      values.set(arg, argv[index + 1] as string)
      index += 1
    } else return undefined
  }
  return { values, switches }
}

/**
 * The credential from exactly one source, or undefined when none or both are given. An unreadable
 * file throws the native error unchanged (the start fails).
 */
function credentialOf(file: string | undefined): string | undefined {
  /** Environment value. */
  const fromEnv = process.env[APP_CLIENT_ENV]?.trim()
  /** Whether the environment gives one. */
  const hasEnv = fromEnv !== undefined && fromEnv !== ''
  if (hasEnv === (file !== undefined)) return undefined
  if (hasEnv) return fromEnv
  /** File value. */
  const fromFile = readFileSync(file as string, 'utf8').trim()
  return fromFile === '' ? undefined : fromFile
}

/** Runs the command line; returns the exit code (0 keeps the server running). */
async function main(argv: readonly string[]): Promise<number> {
  /** Parsed flags. */
  const args = argv[0] === 'serve' ? parse(argv.slice(1)) : undefined
  /** Catalog URL. */
  const service = args?.values.get('--service')
  /** Credential. */
  const appClient =
    args === undefined || service === undefined
      ? undefined
      : credentialOf(args.values.get('--app-client-file'))
  if (args === undefined || service === undefined || appClient === undefined) {
    console.error(USAGE)
    return 2
  }
  /** Started server URL. */
  const url = await new ConsoleServer({
    service,
    appClient,
    dev: args.switches.has('--dev')
  }).start(Number(args.values.get('--port') ?? 0))
  console.log(JSON.stringify({ url }))
  return 0
}

/** Exit code; the server keeps the process alive after a successful start. */
const code = await main(process.argv.slice(2))
if (code !== 0) process.exit(code)
