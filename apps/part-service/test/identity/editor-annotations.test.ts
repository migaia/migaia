import { afterEach, describe, expect, it } from 'vitest'
import { codeOf, key, NOTE, Org } from '../org.ts'

/** Open org fixtures to close after each test. */
const openOrgs: Org[] = []

afterEach(async () => {
  for (const org of openOrgs.splice(0)) await org.close()
})

/** Creates a fragment descriptor whose body renders `tag`. */
function fragment(id: string, tag = 'ui.box@1') {
  return { kind: 'fragment', id, fragment: { node: { tag } } }
}

/** Launches and redeems an editor session for `session` bound to `project` in `shop`. */
async function openEditorSession(org: Org, session: string, project = 'site') {
  /** Registered editor app client credential. */
  const editorClient = await org.h.appClient('editor')
  /** Launch response carrying the ticket URL. */
  const launched = await org.h.call(
    'editor.launch',
    { project },
    { session, tenant: org.tenant, workspace: 'shop' }
  )
  /** Raw entry ticket from the URL fragment. */
  const ticket = (launched.body.output.url as string).split('#ticket=')[1] as string
  /** Redeemed editor session response. */
  const redeemed = await org.h.call(
    'editor.redeem',
    { ticket },
    { appClient: editorClient, origin: null }
  )
  return {
    editorClient,
    session: redeemed.headers.get('part-session-set') as string
  }
}

describe('editor session annotation boundaries', () => {
  it('allows editor sessions to annotate bound-project material revisions and blocks others', async () => {
    /** Fixture with bound project site, sibling p2 and workspace material. */
    const org = await Org.open()
    openOrgs.push(org)
    await org.project('p2')
    const ownMat = await org.ok('material.create', {
      scope: { level: 'project', id: 'site' },
      note: NOTE,
      descriptor: fragment('p-site.card@1')
    })
    const p2Mat = await org.ok('material.create', {
      scope: { level: 'project', id: 'p2' },
      note: NOTE,
      descriptor: fragment('p-p2.card@1')
    })
    const wsMat = await org.ok('material.create', {
      scope: { level: 'workspace', id: 'shop' },
      note: NOTE,
      descriptor: fragment('w-shop.card@1')
    })
    const { editorClient, session } = await openEditorSession(org, org.owner.session, 'site')
    const opts = { session, partAppClient: editorClient, origin: null }

    const okAnnotate = await org.cmd(
      'history.annotate',
      {
        idempotencyKey: key(),
        ref: `revision:p-site.card@1#${ownMat.revision.revision}`,
        annotation: { text: 'bound ok' }
      },
      opts
    )
    expect(okAnnotate.status).toBe(200)

    const siblingAnnotate = await org.cmd(
      'history.annotate',
      {
        idempotencyKey: key(),
        ref: `revision:p-p2.card@1#${p2Mat.revision.revision}`,
        annotation: { text: 'sibling blocked' }
      },
      opts
    )
    expect(codeOf(siblingAnnotate)).toBe('SCOPE_NOT_FOUND')

    const wsAnnotate = await org.cmd(
      'history.annotate',
      {
        idempotencyKey: key(),
        ref: `revision:w-shop.card@1#${wsMat.revision.revision}`,
        annotation: { text: 'ws blocked' }
      },
      opts
    )
    expect(codeOf(wsAnnotate)).toBe('AUTH_FORBIDDEN')
  })
})
