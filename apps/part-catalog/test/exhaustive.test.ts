import { commandCatalog } from '@migaia/part-contract/commands'
import { afterEach, describe, expect, it } from 'vitest'
import { codeOf, key, NOTE, Org } from './org.ts'

/** Fixtures to close. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** Generic input reaching the permission check of any command (it runs before the schema). */
const INPUT = {
  project: 'site',
  expectedVersion: 0,
  note: NOTE,
  ref: 'label:x',
  annotation: { text: 'x' }
}

/** Two tenants: `acme` (the fixture) and `globex` (another owner with an agent and a token). */
async function tenants() {
  const acme = await Org.open()
  open.push(acme)
  await acme.manifest()
  const globex = await acme.h.signup('g@x.io', 'G')
  /** Agent of globex. */
  const created = await acme.h.call(
    'org.createPrincipal',
    { idempotencyKey: key(), title: 'Bot' },
    { session: globex.session, tenant: globex.id }
  )
  const issued = await acme.h.call(
    'org.issueToken',
    { principal: created.body.output.principal.id, label: 'x', expiresInDays: 1 },
    { session: globex.session, tenant: globex.id }
  )
  const pat = await acme.h.call(
    'auth.createPersonalToken',
    { label: 'cli', access: 'write', expiresInDays: 1 },
    { session: globex.session, tenant: globex.id }
  )
  return {
    acme,
    globex,
    credentials: {
      session: { session: globex.session },
      agent: { bearer: issued.body.output.token as string },
      pat: { bearer: pat.body.output.token as string }
    }
  }
}

describe('exhaustive isolation over the contract', () => {
  it('answers every tenant and workspace command of a foreign tenant like a missing one', async () => {
    const { acme, credentials } = await tenants()
    const before = JSON.stringify(await acme.h.store.kv.scan(`t/${acme.tenant}/`))
    /** Mismatches found. */
    const mismatches: string[] = []
    for (const entry of commandCatalog()) {
      if (entry.level === 'service') continue
      for (const [kind, credential] of Object.entries(credentials)) {
        /** Route options. */
        const at = (tenant: string) =>
          entry.level === 'tenant'
            ? { ...credential, tenant }
            : { ...credential, tenant, workspace: 'shop' }
        const input = { idempotencyKey: key(), ...INPUT }
        const foreign = await acme.h.call(entry.name, input, at(acme.tenant))
        const missing = await acme.h.call(
          entry.name,
          { ...input, idempotencyKey: key() },
          at('nobody')
        )
        if (foreign.text !== missing.text)
          mismatches.push(`${entry.name}/${kind}: ${foreign.text} vs ${missing.text}`)
        if (
          !['SCOPE_NOT_FOUND', 'COMMAND_AGENT_FORBIDDEN', 'AUTH_FORBIDDEN'].includes(
            codeOf(foreign) ?? ''
          )
        )
          mismatches.push(`${entry.name}/${kind}: ${foreign.text}`)
      }
    }
    expect(mismatches).toEqual([])
    expect(JSON.stringify(await acme.h.store.kv.scan(`t/${acme.tenant}/`))).toBe(before)
    expect(await acme.h.store.kv.scan('t/nobody/')).toEqual([])
  }, 120000)

  it('checks the credential kind of every byte route before the scope', async () => {
    const { acme, credentials } = await tenants()
    const own = {
      session: { session: acme.owner.session },
      pat: { bearer: await acme.pat(acme.owner) },
      agent: {
        bearer: (await acme.agent([{ scope: { workspace: 'shop' }, access: 'write' }])).token
      }
    }
    const hash = `sha256-${'A'.repeat(43)}`
    /** Byte routes with the credentials they accept (editor sessions aside). */
    const routes: { method: string; path: string; accepts: string[] }[] = [
      { method: 'PUT', path: 'm/x.js', accepts: ['session', 'pat'] },
      { method: 'PUT', path: `snapshots/${hash}`, accepts: ['session', 'pat'] },
      { method: 'PUT', path: `snapshots/${hash}/sources`, accepts: ['session', 'pat'] },
      { method: 'PUT', path: `manifests/${hash}`, accepts: ['session', 'pat'] },
      { method: 'GET', path: 'env/prod/snapshot', accepts: ['session', 'pat', 'agent'] },
      { method: 'GET', path: 'drafts/m/x.js', accepts: ['session', 'pat', 'agent'] },
      { method: 'GET', path: 'drafts/src/x.ts', accepts: ['session', 'pat', 'agent'] },
      { method: 'PUT', path: `assets/${hash}`, accepts: ['session', 'pat'] },
      { method: 'GET', path: `assets/${hash}`, accepts: ['session', 'pat', 'agent'] }
    ]
    /** Mismatches found. */
    const mismatches: string[] = []
    for (const route of routes)
      for (const kind of ['session', 'pat', 'agent'] as const) {
        const send = (project: string, credential: Record<string, string>) =>
          acme.h.request(
            route.method,
            `/t/${acme.tenant}/w/shop/p/${project}/${route.path}`,
            route.method === 'PUT' ? '{}' : undefined,
            credential
          )
        if (!route.accepts.includes(kind)) {
          const existing = await send('site', own[kind])
          const missing = await send('nothing', own[kind])
          if (codeOf(existing) !== 'AUTH_FORBIDDEN' || existing.text !== missing.text)
            mismatches.push(
              `${route.method} ${route.path}/${kind}: ${existing.text} vs ${missing.text}`
            )
          continue
        }
        const foreign = await send('site', credentials[kind])
        const missing = await send('nothing', credentials[kind])
        if (codeOf(foreign) !== 'SCOPE_NOT_FOUND' || foreign.text !== missing.text)
          mismatches.push(
            `${route.method} ${route.path}/${kind} foreign: ${foreign.text} vs ${missing.text}`
          )
      }
    expect(mismatches).toEqual([])
    for (const path of [
      `/public/t/${acme.tenant}/a/${hash}`,
      `/t/${acme.tenant}/w/shop/p/site/m/x.js`
    ]) {
      const anonymous = await acme.h.request('GET', path, undefined, { origin: null })
      const invalid = await acme.h.request('GET', path, undefined, { origin: null, bearer: 'nope' })
      expect(invalid.text).toBe(anonymous.text)
    }
    expect(
      (
        await acme.h.request('GET', `/t/${acme.tenant}/w/shop/p/site/drafts/m/x.js`, undefined, {
          origin: null
        })
      ).status
    ).toBe(401)
  }, 120000)
})
