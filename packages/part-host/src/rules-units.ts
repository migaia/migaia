/**
 * Rules units (`rules/<id>.ts`, `defineRules`): the values a canvas, an editor or a service
 * follows, each with a name and limits. This module gives code the plain values, finds one rule by
 * its path and checks every value against its limits.
 */
import type { IFinding } from './check.ts'
import { isRule, type IRule, type IRuleGroup, type IRulesConfig } from './define.ts'
import { HostErrorCode } from './error-code.ts'
import type { IProject, IUnit } from './scan-types.ts'
import { hostErrorText } from './text.ts'

/** Rule or group at dotted `path` of `config`; undefined when there is none. */
export function ruleAt(config: IRulesConfig, path: string): IRule | IRuleGroup | undefined {
  /** Entry reached so far. */
  let entry: IRule | IRuleGroup = config.rules
  for (const name of path.split('.')) {
    if (isRule(entry) || !Object.hasOwn(entry, name)) return undefined
    entry = entry[name] as IRule | IRuleGroup
  }
  return entry
}

/** Addresses of every rule and group of unit `id`, in declaration order. */
export function ruleAddresses(id: string, config: IRulesConfig): readonly string[] {
  /** Addresses found. */
  const out: string[] = []
  collectAddresses(config.rules, `rules:${id}#`, out)
  return out
}

/** Adds the address of every entry of `group` to `out`. */
function collectAddresses(group: IRuleGroup, prefix: string, out: string[]): void {
  for (const [name, entry] of Object.entries(group)) {
    out.push(`${prefix}${name}`)
    if (!isRule(entry)) collectAddresses(entry, `${prefix}${name}.`, out)
  }
}

/** What is wrong with the value of `rule`; undefined when it keeps its limits. */
function ruleProblem(rule: IRule): string | undefined {
  const { value, min, max, options } = rule
  if (options !== undefined) {
    /** Allowed values; a list value is checked item by item. */
    const allowed = new Set<unknown>(options)
    for (const item of Array.isArray(value) ? value : [value])
      if (!allowed.has(item)) return `${JSON.stringify(item)} is not one of ${options.join(', ')}`
  }
  if (min === undefined && max === undefined) return undefined
  if (typeof value !== 'number') return `${JSON.stringify(value)} is not a number`
  if (min !== undefined && value < min) return `${value} is below the minimum ${min}`
  if (max !== undefined && value > max) return `${value} is above the maximum ${max}`
  return undefined
}

/** Reports every rule of `group` whose value breaks its limits. */
function checkGroup(unit: IUnit, group: IRuleGroup, prefix: string, findings: IFinding[]): void {
  for (const [name, entry] of Object.entries(group)) {
    /** Dotted path of the entry. */
    const path = `${prefix}${name}`
    if (!isRule(entry)) {
      checkGroup(unit, entry, `${path}.`, findings)
      continue
    }
    /** First broken limit. */
    const problem = ruleProblem(entry)
    if (problem === undefined) continue
    findings.push({
      level: 'error',
      path: unit.path,
      code: HostErrorCode.RULE_INVALID,
      address: `rules:${unit.id}#${path}`,
      message: `[${HostErrorCode.RULE_INVALID}] ${hostErrorText.ruleInvalid(unit.id, path, problem)}`
    })
  }
}

/** Checks the values of every rules unit against their limits. */
export function checkRules(project: IProject, findings: IFinding[]): void {
  for (const unit of project.units.values())
    if (unit.config.kind === 'rules') checkGroup(unit, unit.config.rules, '', findings)
}
