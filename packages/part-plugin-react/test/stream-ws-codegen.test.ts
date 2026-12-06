/**
 * The React target gives a WebSocket stream `transport: "websocket"` and its `protocols` in the
 * `ResourceStream` options, and a send entry on the resource command object that calls the stream's
 * `send`, for the built-in and the tanstack engines. A page step calling the stream compiles to a
 * call on that command object. SSE streams get no entry.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, scanProject } from '@migaia/part-host'
import { reactTarget } from '../src/index.ts'

/** Temp project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Resource module; `emit` is an optional `emit: '<engine>',` line. */
function resourceSource(emit: string): string {
  return `import { defineResource } from '@migaia/part-host'
export type IOpsNote = { readonly id: string; readonly text: string; readonly at: string }
export type IOpsNoteDraft = { readonly text: string }
export default defineResource({
  ${emit}
  operations: { list: 'fetchNotes', notes: 'openNotes', events: 'openNotes' },
  reads: ['list'],
  streams: {
    notes: { transport: 'websocket', protocols: ['ops-notes.v1'], payload: 'IOpsNote', send: 'IOpsNoteDraft', fold: 'replace' },
    events: { payload: 'IOpsNote', fold: 'replace' }
  }
})
export async function fetchNotes(): Promise<IOpsNote[]> { return [] }
export function openNotes() { return { url: '/notes', options: {} } }
`
}

/** Generated files of a project whose resource uses `emit`, keyed by file name below the output. */
async function emitProject(emit: string): Promise<ReadonlyMap<string, string>> {
  /** Fresh project root. */
  const root = mkdtempSync(join(tmpdir(), 'react-stream-ws-codegen-'))
  roots.push(root)
  /** Project files by relative path. */
  const files: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'ws' }),
    'part.config.ts': `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['query-tanstack'] })\n`,
    'resources/ops-notes-api.ts': resourceSource(emit),
    'parts/box/index.tsx': `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: { text: 'string' }, events: ['click'], container: true })\nexport function Box() { return null }\n`,
    'pages/home.json': JSON.stringify({
      id: 'home',
      route: '/',
      root: {
        id: 'home-box',
        part: 'box',
        bind: { text: { resource: 'ops-notes-api.notes', select: 'connection.state' } },
        on: {
          click: { steps: [{ resource: 'ops-notes-api.notes', args: { text: 'hi' } }] }
        }
      }
    })
  }
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  /** Scanned project. */
  const project = await scanProject(root)
  /** Output folder. */
  const outDir = join(root, '.generated')
  /** Emitted files by absolute path. */
  const emitted = reactTarget.emit(project, buildGraph(project), { outDir, dev: false })
  return new Map([...emitted].map(([path, text]) => [path.slice(outDir.length + 1), text]))
}

/** Generated wiring module. */
function wiringOf(files: ReadonlyMap<string, string>): string {
  /** Wiring text. */
  const wiring = files.get('wiring.ts')
  if (wiring === undefined) throw new Error(`no wiring.ts in ${[...files.keys()].join(', ')}`)
  return wiring
}

describe('WebSocket stream codegen', () => {
  it('passes the transport and protocols to the ResourceStream', async () => {
    /** Wiring of the built-in engine. */
    const wiring = wiringOf(await emitProject(''))
    expect(wiring).toContain(
      'new ResourceStream<payload_ops_notes_api_notes, payload_ops_notes_api_notes>("ops-notes-api.notes", op_ops_notes_api_notes, { fold: "replace", transport: "websocket", protocols: ["ops-notes.v1"] })'
    )
    expect(wiring).toContain(
      'new ResourceStream<payload_ops_notes_api_events, payload_ops_notes_api_events>("ops-notes-api.events", op_ops_notes_api_events, { fold: "replace" })'
    )
  })

  it('adds a send entry to the command object for the built-in and tanstack engines', async () => {
    for (const emit of ['', "emit: 'tanstack',"]) {
      /** Wiring for this engine. */
      const wiring = wiringOf(await emitProject(emit))
      /** Line that defines or extends the command object with the send entry. */
      const entry = wiring
        .split('\n')
        .find((line) => line.includes('resource_ops_notes_api') && /\bnotes\s*:/.test(line))
      expect(entry, emit).toBeDefined()
      expect(entry, emit).toContain('read_ops_notes_api_notes.send(message)')
      expect(entry, emit).not.toMatch(/\bevents\s*:/)
    }
  })

  it('compiles a page step on the stream to a call on the command object', async () => {
    /** Generated page module. */
    const page = [...(await emitProject('')).entries()].find(([name]) => name.includes('home'))?.[1]
    expect(page).toMatch(
      /resource_ops_notes_api[^\n]*\["notes"\]\(|resource_ops_notes_api\.notes\(/
    )
  })
})
