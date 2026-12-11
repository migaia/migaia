import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { HostErrorCode } from '../src/error-code.ts'
import { buildGraph } from '../src/graph.ts'
import type { IGraph } from '../src/graph-types.ts'
import { scanProject, type IProject } from '../src/scan.ts'
import {
  AGENT_MAP_HMR_EVENT,
  AgentMapController,
  DEV_SERVER_DISCOVERY_REL,
  removeDevServerDiscovery,
  writeDevServerDiscovery
} from '../src/vite/agent-map.ts'
import type { IViteDevServerLike } from '../src/vite/spa.ts'
import { fakeRequest, fakeResponse } from './helpers/fake-http.ts'
import { cleanupFlowProjects, flowProject } from './helpers/flow-fixture.ts'

/** Temporary directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  cleanupFlowProjects()
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Dev server double recording every HMR send, through `hot` or through `ws`. */
type IRecordingServer = {
  readonly server: IViteDevServerLike
  readonly sent: unknown[]
}

/** Server double broadcasting through `hot.send` when `viaHot`, else through `ws.send`. */
function recordingServer(viaHot: boolean): IRecordingServer {
  /** Payloads sent. */
  const sent: unknown[] = []
  /** Structural server double. */
  const server = viaHot
    ? { hot: { send: (event: string, data: unknown) => sent.push({ event, data }) } }
    : { ws: { send: (payload: unknown) => sent.push(payload) } }
  return { server: server as unknown as IViteDevServerLike, sent }
}

/** Parsed JSON response of one request handled by `controller`. */
async function call(
  controller: AgentMapController,
  server: IViteDevServerLike,
  method: string,
  url: string,
  body = '',
  snapshot?: { readonly project: IProject; readonly graph: IGraph }
): Promise<{ readonly status: number; readonly json: Record<string, any> }> {
  const { fake, res } = fakeResponse()
  await controller.handleHttpRequest(
    fakeRequest(body === '' ? [] : [body], method, url),
    res,
    server,
    'demo',
    () => snapshot
  )
  return { status: fake.statusCode, json: JSON.parse(fake.body ?? 'null') }
}

/** Scanned base fixture project and its graph. */
async function snapshotOf(): Promise<{ readonly project: IProject; readonly graph: IGraph }> {
  /** Scanned project. */
  const project = await scanProject(flowProject({}))
  return { project, graph: buildGraph(project) }
}

describe('dev server discovery file', () => {
  it('writes and removes the discovery file', () => {
    /** Project root. */
    const root = mkdtempSync(join(tmpdir(), 'part-agent-map-'))
    temps.push(root)
    /** Written discovery file. */
    const file = writeDevServerDiscovery(root, 'http://localhost:5173/')
    expect(file).toBe(join(root, DEV_SERVER_DISCOVERY_REL))
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({
      url: 'http://localhost:5173/',
      pid: process.pid
    })
    removeDevServerDiscovery(root)
    expect(existsSync(file)).toBe(false)
    // Removing twice is a no-op.
    removeDevServerDiscovery(root)
  })
})

describe('AgentMapController HTTP channel', () => {
  it('records activity, normalizes fields and serves it after a cursor', async () => {
    /** Controller under test. */
    const controller = new AgentMapController()
    const { server, sent } = recordingServer(true)
    expect((await call(controller, server, 'GET', '/__part/agent/event')).status).toBe(405)
    /** First recorded call with every optional field. */
    const first = await call(
      controller,
      server,
      'POST',
      '/__part/agent/event',
      JSON.stringify({
        type: 'edit',
        tool: 'edit_node',
        addresses: ['page:home', 3],
        trace: ['a'],
        impact: ['b'],
        edited: ['c'],
        detail: 'moved',
        ts: 42
      })
    )
    expect(first.status).toBe(200)
    expect(first.json.event).toEqual({
      channel: 'activity',
      type: 'edit',
      tool: 'edit_node',
      addresses: ['page:home', '3'],
      trace: ['a'],
      impact: ['b'],
      edited: ['c'],
      detail: 'moved',
      ts: 42,
      seq: 1
    })
    /** Second call with only invalid or missing fields. */
    const second = await call(
      controller,
      server,
      'POST',
      '/__part/agent/event',
      JSON.stringify({ type: 'other' })
    )
    expect(second.json.event).toMatchObject({
      type: 'read',
      tool: 'unknown',
      addresses: [],
      seq: 2
    })
    expect(second.json.event).not.toHaveProperty('trace')
    expect(typeof second.json.event.ts).toBe('number')
    expect(sent[0]).toEqual({ event: AGENT_MAP_HMR_EVENT, data: first.json.event })
    /** Malformed body. */
    const bad = await call(controller, server, 'POST', '/__part/agent/event', '{oops')
    expect(bad.status).toBe(400)
    expect(bad.json.code).toBe(HostErrorCode.EDIT_INVALID_COMMAND)
    /** Calls after the first. */
    const page = await call(controller, server, 'GET', '/__part/agent/activity?after=1')
    expect(page.json.items.map((e: { seq: number }) => e.seq)).toEqual([2])
    expect(page.json.cursor).toBe(2)
  })

  it('records preview problems and viewing state', async () => {
    /** Controller under test. */
    const controller = new AgentMapController()
    const { server } = recordingServer(false)
    expect(
      (
        await call(
          controller,
          server,
          'POST',
          '/__part/preview/problem',
          JSON.stringify({ kind: 'error', message: 'boom' })
        )
      ).json
    ).toEqual({ ok: true })
    /** Problem rejected for a non-object body. */
    const rejected = await call(controller, server, 'POST', '/__part/preview/problem', '[1]')
    expect(rejected).toEqual({
      status: 400,
      json: { ok: false, code: HostErrorCode.EDIT_INVALID_COMMAND }
    })
    expect(
      (await call(controller, server, 'POST', '/__part/agent/viewing', 'not json')).status
    ).toBe(400)
    await call(
      controller,
      server,
      'POST',
      '/__part/agent/viewing',
      JSON.stringify({ page: 'home', selected: ['node:home/a', 1] })
    )
    /** Problems after the start. */
    const problems = await call(controller, server, 'GET', '/__part/preview/problems?after=x')
    expect(problems.json.items).toMatchObject([{ kind: 'error', message: 'boom' }])
    /** Focus state including viewing. */
    const state = await call(controller, server, 'GET', '/__part/agent/focus')
    expect(state.json).toMatchObject({
      ok: true,
      focus: null,
      trail: [],
      viewing: { page: 'home', selected: ['node:home/a'] }
    })
    expect((await call(controller, server, 'GET', '/__part/elsewhere')).status).toBe(404)
  })

  it('sets, validates and clears the focus target', async () => {
    /** Controller under test. */
    const controller = new AgentMapController()
    const { server, sent } = recordingServer(false)
    /** Scanned project snapshot. */
    const snapshot = await snapshotOf()
    expect((await call(controller, server, 'DELETE', '/__part/agent/focus')).status).toBe(405)
    /** Focus without a snapshot. */
    const noSnapshot = await call(
      controller,
      server,
      'POST',
      '/__part/agent/focus',
      JSON.stringify({ address: 'page:home' })
    )
    expect(noSnapshot.status).toBe(404)
    expect(noSnapshot.json.error).toBe(
      'agent focus target "demo" does not exist in the project graph'
    )
    /** Focus on one address with a note. */
    const set = await call(
      controller,
      server,
      'POST',
      '/__part/agent/focus',
      JSON.stringify({ address: 'page:home', note: 'look here' }),
      snapshot
    )
    expect(set.status).toBe(200)
    expect(set.json.focus).toMatchObject({
      address: 'page:home',
      addresses: ['page:home'],
      note: 'look here'
    })
    expect(sent.at(-1)).toMatchObject({
      type: 'custom',
      event: AGENT_MAP_HMR_EVENT,
      data: { channel: 'focus', focus: { address: 'page:home' } }
    })
    /** Focus with an unknown address in a list. */
    const unknown = await call(
      controller,
      server,
      'POST',
      '/__part/agent/focus',
      JSON.stringify({ addresses: ['page:home', 'page:nowhere'] }),
      snapshot
    )
    expect(unknown.status).toBe(404)
    expect(unknown.json.code).toBe(HostErrorCode.AGENT_FOCUS_UNKNOWN_ADDRESS)
    expect(unknown.json.error).toContain('"page:nowhere"')
    /** Focus without any address. */
    const empty = await call(
      controller,
      server,
      'POST',
      '/__part/agent/focus',
      JSON.stringify({ address: '' }),
      snapshot
    )
    expect(empty.status).toBe(404)
    /** Focus with an unparseable body. */
    const broken = await call(controller, server, 'POST', '/__part/agent/focus', '{', snapshot)
    expect(broken.status).toBe(404)
    expect(broken.json.code).toBe(HostErrorCode.AGENT_FOCUS_UNKNOWN_ADDRESS)
    /** Cleared focus. */
    const cleared = await call(
      controller,
      server,
      'POST',
      '/__part/agent/focus',
      JSON.stringify({ clear: true }),
      snapshot
    )
    expect(cleared.json).toEqual({ ok: true, focus: null })
    expect(controller.getState('demo').focus).toBeNull()
  })

  it('clears focus and rejects an empty address list when called directly', () => {
    /** Controller under test. */
    const controller = new AgentMapController()
    const { server } = recordingServer(true)
    expect(controller.setFocus('demo', {} as IProject, {} as IGraph, { clear: true }, server)).toBe(
      null
    )
    expect(() =>
      controller.setFocus('demo', {} as IProject, {} as IGraph, { addresses: [] }, server)
    ).toThrow(expect.objectContaining({ code: HostErrorCode.AGENT_FOCUS_UNKNOWN_ADDRESS }))
  })
})
