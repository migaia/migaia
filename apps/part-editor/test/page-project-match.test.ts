/**
 * An editor session is bound to one project. A page address that names another project must not
 * open the bound one, or the user would edit a project other than the one in the address bar.
 */
import { TsHeader } from '@migaia/part-contract'
import { afterEach, describe, expect, it } from 'vitest'
import { EditorServer } from '../src/server.ts'

/** Project the stub session is bound to. */
const BOUND = { tenant: 'acme', workspace: 'main', project: 'orders-admin' }

/** Active servers torn down after each test. */
const cleanups: (() => Promise<void> | void)[] = []

afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()?.()
})

/** Service stub answer: a redeemed ticket, or the signed-in user with the bound project. */
function answerOf(request: Request): Response {
  if (new URL(request.url).pathname === '/cmd/editor.redeem')
    return Response.json(
      { output: BOUND },
      { headers: { [TsHeader.sessionSet]: 'sid-match-1', [TsHeader.sessionMaxAge]: '3600' } }
    )
  return Response.json({ output: { user: { id: 'u1', displayName: 'Lin Wei' }, editor: BOUND } })
}

describe('editor page address and session project', () => {
  it('opens the bound project and refuses the address of another one', async () => {
    /** Service stub. */
    const service = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: answerOf })
    cleanups.push(() => service.stop(true))
    /** Editor server on the stub. */
    const editor = new EditorServer({
      service: `http://127.0.0.1:${service.port}`,
      editorOrigin: 'http://127.0.0.1',
      appClient: 'test-secret'
    })
    /** Editor origin. */
    const origin = new URL(await editor.start(0)).origin
    cleanups.push(() => editor.stop())
    /** Launch answer carrying the session cookie. */
    const launch = await fetch(`${origin}/launch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1' },
      body: JSON.stringify({ ticket: 'ticket-match-1' })
    })
    /** Session cookie pair. */
    const cookie = (launch.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    /** Status of one page address with the session. */
    const statuses: number[] = []
    for (const path of [
      '/t/acme/w/main/p/orders-admin/e',
      '/t/acme/w/main/p/orders-admin/e/pages/home',
      '/',
      '/t/acme/w/main/p/other-project/e',
      '/t/acme/w/other/p/orders-admin/e',
      '/t/other/w/main/p/orders-admin/e'
    ])
      statuses.push((await fetch(origin + path, { headers: { cookie } })).status)

    expect(statuses).toEqual([200, 200, 200, 404, 404, 404])

    /** Status and error text of a session read sent by an open page. */
    const readFrom: (readonly [number, unknown])[] = []
    for (const page of [
      'orders-admin/e?lang=zh',
      'other-project/e?lang=zh',
      'other-project/e?lang=en'
    ]) {
      const answer = await fetch(`${origin}/api/session`, {
        headers: { cookie, referer: `${origin}/t/acme/w/main/p/${page}` }
      })
      readFrom.push([answer.status, ((await answer.json()) as { error?: unknown }).error])
    }
    // A tab left open on another project must not read or write the one opened last; its status
    // line tells the user what to do, in the language of the page.
    expect(readFrom).toEqual([
      [200, undefined],
      [409, '已在其他标签页打开另一个项目，请从控制台重新打开此项目'],
      [409, 'Another project is open in another tab; open this one again from the console']
    ])
  })
})
