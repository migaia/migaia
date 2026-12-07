#!/usr/bin/env bun
import { readAppClient } from './app-client.ts'
import { EditorServer } from './server.ts'
import { stopOnSignal } from './stop-on-signal.ts'
import { USAGE } from './text.ts'

/** Value after a flag, or undefined. */
function flag(argv: readonly string[], name: string): string | undefined {
  /** Position of the flag. */
  const index = argv.indexOf(name)
  return index === -1 ? undefined : argv[index + 1]
}

/**
 * Runs `serve --service <url> --editor-origin <url> [--dev-server <url>] [--app-client-file <path>]
 * [--port 0]` and prints `{ url }`. The credential comes from `PART_APP_CLIENT` first.
 */
async function main(argv: readonly string[]): Promise<number> {
  /** Catalog URL. */
  const service = flag(argv, '--service')
  /** Public origin of this server. */
  const editorOrigin = flag(argv, '--editor-origin')
  /** Optional Vite codegen dev-server URL proxied for `/__part/*` and preview iframe. */
  const devServer = flag(argv, '--dev-server')
  /** Whether `--dev` live rebuild watchers are enabled. */
  const dev = argv.includes('--dev')
  if (argv[0] !== 'serve' || service === undefined || editorOrigin === undefined) {
    console.error(USAGE)
    return 2
  }
  /** Editor server, stopped on Ctrl+C or a kill signal. */
  const server = new EditorServer({
    service,
    editorOrigin: editorOrigin.replace(/\/$/, ''),
    appClient: readAppClient(flag(argv, '--app-client-file')),
    ...(devServer === undefined ? {} : { devServer: devServer.replace(/\/$/, '') }),
    ...(dev ? { dev: true } : {})
  })
  /** Started server URL. */
  const url = await server.start(Number(flag(argv, '--port') ?? 0))
  stopOnSignal(server, process)
  console.log(JSON.stringify({ url }))
  return 0
}

/** Exit code; the server keeps the process alive after a successful start. */
const code = await main(process.argv.slice(2))
if (code !== 0) process.exit(code)
