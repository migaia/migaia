import { afterEach, describe, expect, it } from 'vitest'
import { codeOf, fileChange, injectFailure, key, NOTE, Org } from './org.ts'

/** Fixtures to close. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** Fixture with one saved project file. */
async function fixture() {
  const org = await Org.open()
  open.push(org)
  await org.save('site', [fileChange('pages/home.json', '{"title":"home"}')])
  return org
}

/** Every key and value of the project, as text. */
async function projectState(org: Org): Promise<string> {
  return JSON.stringify(
    (await org.h.store.kv.scan(`t/${org.tenant}/w/shop/p/site/`)).filter(
      (entry) => !entry.key.endsWith('/audit-seq')
    )
  )
}

/** True when `error` or an error on its cause chain is `target`. */
function onChain(error: unknown, target: unknown): boolean {
  let current = error
  for (let depth = 0; depth < 8 && current !== undefined; depth += 1) {
    if (current === target) return true
    current = (current as { cause?: unknown }).cause
  }
  return false
}

describe('one transaction per command (atomicity and audit)', () => {
  it('rolls back every step of restore and publish on an injected failure', async () => {
    const org = await fixture()
    for (const [marker, name] of [
      ['/ckpt/', 'draft.restore'],
      ['/draft', 'draft.restore'],
      ['/catalog-state', 'release.publish']
    ] as const) {
      const draft = await org.draft('site')
      const before = await projectState(org)
      const injected = new Error(`injected ${marker}`)
      const restore = injectFailure(
        org,
        (k) => k.includes(marker) && !k.includes('/audit'),
        injected
      )
      let caught: unknown
      try {
        await org.cmd(
          name,
          name === 'draft.restore'
            ? {
                idempotencyKey: key(),
                project: 'site',
                expectedVersion: draft.version,
                ref: draft.latestCheckpoint,
                note: NOTE
              }
            : { idempotencyKey: key(), project: 'site', env: 'dev', note: NOTE }
        )
      } catch (error) {
        caught = error
      } finally {
        restore()
      }
      expect(onChain(caught, injected), marker).toBe(true)
      expect(await projectState(org), marker).toBe(before)
    }
  })

  it('writes a failure audit when the command transaction fails, and reports when that fails too', async () => {
    const org = await fixture()
    const draft = await org.draft('site')
    const injected = new Error('audit write')
    let left = 1
    let restore = injectFailure(org, (k) => k.includes(`/audit/`) && left-- > 0, injected)
    await expect(
      org.cmd('draft.checkpoint', {
        idempotencyKey: key(),
        project: 'site',
        expectedVersion: draft.version,
        label: 'a',
        note: NOTE
      })
    ).rejects.toBe(injected)
    restore()
    expect(await org.keys('w/shop/p/site/label/')).toEqual([])
    const failed = (
      await org.h.store.kv.scan<{ command?: string; outcome: string }>(`t/${org.tenant}/audit/`)
    ).filter((entry) => entry.value.command === 'draft.checkpoint')
    expect(failed.map((entry) => entry.value.outcome)).toEqual(['rejected'])
    const business = new Error('business write')
    let step = 0
    restore = injectFailure(
      org,
      (k) => (k.includes('/ckpt/') && step++ === 0) || (k.includes('/audit/') && step > 0),
      business
    )
    await expect(
      org.cmd('draft.checkpoint', {
        idempotencyKey: key(),
        project: 'site',
        expectedVersion: draft.version,
        label: 'b',
        note: NOTE
      })
    ).rejects.toBe(business)
    restore()
    expect(org.h.logs.some((line) => line.message === 'failure audit could not be written')).toBe(
      true
    )
  })

  it('gives concurrent failing and succeeding commands distinct audit keys from one counter', async () => {
    const org = await fixture()
    const draft = await org.draft('site')
    const before =
      (await org.h.store.kv.json<number>(`t/${org.tenant}/w/shop/p/site/audit-seq`)) ?? 0
    const calls = []
    for (let index = 0; index < 20; index += 1) {
      calls.push(
        org.cmd('draft.checkpoint', {
          idempotencyKey: key(),
          project: 'site',
          expectedVersion: 99,
          label: `x${index}`,
          note: NOTE
        })
      )
      calls.push(
        org.cmd('draft.checkpoint', {
          idempotencyKey: key(),
          project: 'site',
          expectedVersion: draft.version,
          label: `y${index}`,
          note: NOTE
        })
      )
    }
    const answers = await Promise.all(calls)
    expect(answers.filter((answer) => answer.status === 200)).toHaveLength(20)
    expect(answers.filter((answer) => codeOf(answer) === 'VERSION_CONFLICT')).toHaveLength(20)
    const keys = await org.keys('audit-proj/shop/site/')
    expect(new Set(keys).size).toBe(keys.length)
    expect(await org.h.store.kv.json(`t/${org.tenant}/w/shop/p/site/audit-seq`)).toBe(before + 40)
  })
})
