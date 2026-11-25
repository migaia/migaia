import { builtinRules } from '@migaia/part-contract/doctor'
import { afterEach, describe, expect, it } from 'vitest'
import { RULE_POLICY } from '../src/rule-policy.ts'
import { codeOf, key, Org } from './org.ts'

/** Fixtures to close. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

describe('rule severity and rule listing', () => {
  it('adjusts only accessibility and style rules per workspace', async () => {
    const org = await Org.open()
    open.push(org)
    const adjustable = RULE_POLICY.find((rule) => rule.adjustable) as { id: string }
    expect(await org.ok('org.setRuleSeverity', { rule: adjustable.id, severity: 'off' })).toEqual({
      rule: adjustable.id,
      severity: 'off'
    })
    for (const rule of ['security.secret', 'no.such-rule']) {
      const locked = await org.cmd('org.setRuleSeverity', {
        idempotencyKey: key(),
        rule,
        severity: 'warning'
      })
      expect(codeOf(locked)).toBe('RULE_LOCKED')
      expect(locked.body.issues[0].message).toBe(rule)
    }
    expect(
      codeOf(
        await org.cmd('org.setRuleSeverity', {
          idempotencyKey: key(),
          rule: adjustable.id,
          severity: 'info'
        })
      )
    ).toBe('COMMAND_INPUT_INVALID')
    expect(await org.keys('w/shop/rule-severity')).toEqual([])
    const listed = (await org.read('rules.list', {})).rules
    expect(listed.map((rule: { id: string }) => rule.id)).toEqual(
      builtinRules.map((rule) => rule.id)
    )
    expect(listed.find((rule: { id: string }) => rule.id === adjustable.id).severity).toBe('off')
    expect(listed.find((rule: { id: string }) => rule.id === 'security.secret').adjustable).toBe(
      false
    )
    expect(
      (await org.read('rules.list', {}, org.owner.session, 'ops')).rules.every(
        (rule: { severity?: string }) => rule.severity === undefined
      )
    ).toBe(true)
    expect(codeOf(await org.cmd('rules.list', { workspace: 'shop' }))).toBe('COMMAND_INPUT_INVALID')
    await org.ok('org.setRuleSeverity', { rule: adjustable.id, severity: 'default' })
    expect(
      (await org.read('rules.list', {})).rules.find(
        (rule: { id: string }) => rule.id === adjustable.id
      ).severity
    ).toBeUndefined()
  })
})
