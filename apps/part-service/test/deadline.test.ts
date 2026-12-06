import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { ICommandContext, ICommandHandlers } from '../src/commands/context.ts'
import { CONSOLE } from './identity/harness.ts'
import { codeOf, key, NOTE, Org } from './org.ts'

/** Fixtures to close. */
const open: Org[] = []
/** Temporary directories removed after each test. */
const tempDirs: string[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Readiness signal resolved once `slowSave` enters execution. */
let entered: (() => void) | undefined

/** Registers a one-shot abort listener that resolves the given promise callback. */
function resolveOnAbort(signal: AbortSignal, resolve: () => void): void {
  signal.addEventListener('abort', () => resolve(), { once: true })
}

/** Resolves once `signal` aborts. */
function waitForAbort(signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve) => resolveOnAbort(signal, resolve))
}

/** Captures the next `entered` resolver and returns its readiness promise. */
function waitForEntered(): Promise<void> {
  return new Promise<void>((resolve) => {
    entered = resolve
  })
}

/** Returns `[outcome, code]` pairs for `draft.save` audit entries of `org`. */
async function draftSaveAudit(
  org: Org
): Promise<readonly { readonly outcome: string; readonly code?: string }[]> {
  /** All audit entries for the tenant. */
  const entries = await org.h.store.kv.scan<{
    command?: string
    outcome: string
    code?: string
  }>(`t/${org.tenant}/audit/`)
  /** Filtered `draft.save` audit entries. */
  const matched: { readonly outcome: string; readonly code?: string }[] = []
  for (const entry of entries)
    if (entry.value.command === 'draft.save')
      matched.push({
        outcome: entry.value.outcome,
        ...(entry.value.code === undefined ? {} : { code: entry.value.code })
      })
  return matched
}

/** Waits until the call's signal aborts (deadline or disconnect), then writes a marker key. */
async function slowSave(context: ICommandContext): Promise<{ output: unknown }> {
  entered?.()
  entered = undefined
  await waitForAbort(context.signal)
  await context.tx.put(`t/${context.scope.tenant}/marker`, 1)
  return { output: {} }
}

/** `draft.save` replaced by the slow handler. */
const SLOW: ICommandHandlers = { 'draft.save': { run: (c) => slowSave(c) } }

describe('deadlines and cancellation', () => {
  it('answers COMMAND_DEADLINE and commits nothing past the deadline', async () => {
    const org = await Org.open({ deadlineMs: 150, handlers: SLOW })
    open.push(org)
    const answer = await org.cmd('draft.save', {
      idempotencyKey: key(),
      project: 'site',
      expectedVersion: 0,
      changes: []
    })
    expect(answer.status).toBe(504)
    expect(codeOf(answer)).toBe('COMMAND_DEADLINE')
    expect(await org.h.store.kv.json(`t/${org.tenant}/marker`)).toBeUndefined()
    expect(await draftSaveAudit(org)).toEqual([{ outcome: 'rejected', code: 'COMMAND_DEADLINE' }])
  })

  it('stops a call whose client disconnects and audits it as cancelled', async () => {
    const org = await Org.open({ handlers: SLOW })
    open.push(org)
    const controller = new AbortController()
    /** Resolves when `slowSave` has entered execution, eliminating timer races. */
    const ready = waitForEntered()
    const pending = org.h.service.server.handle(
      new Request(`http://catalog.test/t/${org.tenant}/w/shop/cmd/draft.save`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'content-type': 'application/json',
          origin: 'http://localhost:5176',
          'ts-authorization': `Session ${org.owner.session}`
        },
        body: JSON.stringify({
          input: { idempotencyKey: key(), project: 'site', expectedVersion: 0, changes: [] }
        })
      }),
      '10.0.0.1'
    )
    await ready
    controller.abort()
    await pending
    expect(await org.h.store.kv.json(`t/${org.tenant}/marker`)).toBeUndefined()
    expect(await draftSaveAudit(org)).toEqual([{ outcome: 'cancelled' }])
  })

  it('returns COMMAND_DEADLINE when OpenAPI material.create is aborted during child execution', async () => {
    /** Project directory for OpenAPI import child. */
    const projectDir = mkdtempSync(join(tmpdir(), 'catalog-openapi-deadline-'))
    tempDirs.push(projectDir)
    /** Fixture with projectDir configured. */
    const org = await Org.open({ projectDir })
    open.push(org)
    const spec = JSON.stringify({
      openapi: '3.0.3',
      info: { title: 'Test', version: '1.0.0' },
      servers: [{ url: 'https://api.example.com' }],
      paths: {
        '/items': {
          get: {
            operationId: 'listItems',
            responses: { '200': { description: 'ok' } }
          }
        }
      }
    })
    /** Request whose signal aborts while `partom import` is running. */
    const response = await org.h.service.server.handle(
      new Request(`http://catalog.test/t/${org.tenant}/w/shop/cmd/material.create`, {
        method: 'POST',
        signal: AbortSignal.timeout(40),
        headers: {
          'content-type': 'application/json',
          origin: CONSOLE,
          'ts-authorization': `Session ${org.owner.session}`
        },
        body: JSON.stringify({
          input: {
            idempotencyKey: key(),
            scope: { level: 'workspace', id: 'shop' },
            note: NOTE,
            openapi: {
              id: 'w-shop.items@1',
              format: 'json',
              document: spec,
              operations: ['listItems']
            }
          }
        })
      }),
      '10.0.0.1'
    )
    const body = (await response.json()) as { error?: { code: string } }
    expect(response.status).toBe(504)
    expect(body.error?.code).toBe('COMMAND_DEADLINE')
  })
})
