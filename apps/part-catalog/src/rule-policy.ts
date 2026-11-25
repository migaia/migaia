import type { IIssue } from '@migaia/part-contract'
import { builtinRules } from '@migaia/part-contract/doctor'

/** Workspace overrides of rule severities (`off` drops the rule's issues). */
export type IRuleSeverities = Readonly<Record<string, 'error' | 'warning' | 'off'>>

/**
 * Categories of built-in rules, by the rule id's first segment, and whether a workspace may adjust
 * them: accessibility (`aria`, `behavior`) and style (`style`, `layout`) rules are adjustable;
 * every other category — including `catalog`, `security`, `event`, `flow`, `remote` and `changeset`
 * — is locked. The table is fixed; a rule whose first segment is not listed is locked.
 */
export const RuleCategory = {
  aria: 'accessibility',
  behavior: 'accessibility',
  style: 'style',
  layout: 'style'
} as const

/** One built-in rule as `rules.list` reports it. */
export type IRulePolicy = {
  readonly id: string
  readonly category: string
  readonly defaultSeverity: 'error' | 'warning'
  readonly adjustable: boolean
}

/** Category of a rule id: its first `.` segment. */
function categoryOf(id: string): string {
  return id.slice(0, Math.max(0, id.indexOf('.'))) || id
}

/** Built-in rules with their category and adjustability, in definition order (fixed set). */
export const RULE_POLICY: readonly IRulePolicy[] = builtinRules.map((rule) => {
  /** Category segment. */
  const segment = categoryOf(rule.id)
  /** Adjustable category, when listed. */
  const adjustable = Object.hasOwn(RuleCategory, segment)
  return {
    id: rule.id,
    category: adjustable ? RuleCategory[segment as keyof typeof RuleCategory] : segment,
    defaultSeverity: rule.severity,
    adjustable
  }
})

/** Adjustable rule ids. */
const ADJUSTABLE: ReadonlySet<string> = new Set(
  RULE_POLICY.filter((rule) => rule.adjustable).map((rule) => rule.id)
)

/** True when a workspace may change the rule's severity. */
export function isAdjustable(rule: string): boolean {
  return ADJUSTABLE.has(rule)
}

/**
 * Issues after the workspace overrides: an adjustable rule set to `off` drops its issues, `error`
 * or `warning` replaces their severity; locked rules are never changed. Linear in the issues.
 */
export function applySeverity(issues: readonly IIssue[], severity: IRuleSeverities): IIssue[] {
  /** Result. */
  const out: IIssue[] = []
  for (const issue of issues) {
    /** Override of the rule. */
    const override = isAdjustable(issue.rule) ? severity[issue.rule] : undefined
    if (override === 'off') continue
    out.push(override === undefined ? issue : { ...issue, severity: override })
  }
  return out
}
