import {
  createRuleEngine,
  descriptorView,
  parseBlueprint,
  type IBlueprint,
  type ICatalogView,
  type IIssue,
  type IPartSnapshot
} from '@migaia/part-contract'
import { builtinRules } from '@migaia/part-contract/doctor'

import { applySeverity, type IRuleSeverities } from './rule-policy.ts'

/** Rule id of a lock definition that no descriptor or module provides. */
export const MISSING_DEFINITION_RULE = 'catalog.definition-missing'

/** Authored-phase built-in issues of one blueprint against a view. */
export function blueprintIssues(document: unknown, view: ICatalogView): readonly IIssue[] {
  return createRuleEngine({ rules: builtinRules, catalog: view }).run(
    'authored',
    parseBlueprint(document)
  )
}

/**
 * Upload validation of a snapshot: built-in authored rules (including `security.secret`) on every
 * blueprint against the snapshot's descriptors, adjusted by optional workspace severities, and
 * every lock definition provided by a descriptor or a module export. Only errors are returned.
 */
export function uploadIssues(snapshot: IPartSnapshot, severities: IRuleSeverities = {}): IIssue[] {
  /** View over the snapshot's descriptors. */
  const view = descriptorView(snapshot.descriptors)
  /** Ids exported by the snapshot's modules. */
  const exported = new Set<string>()
  for (const module of snapshot.lock.modules)
    for (const entry of module.exports) exported.add(entry.id)
  /** Collected errors. */
  const issues: IIssue[] = []
  for (const blueprint of snapshot.blueprints) {
    /** Rule issues adjusted by workspace severity overrides. */
    const adjusted = applySeverity(blueprintIssues(blueprint as IBlueprint, view), severities)
    for (const issue of adjusted) if (issue.severity === 'error') issues.push(issue)
  }
  for (const id of snapshot.lock.definitions)
    if (view.get(id) === undefined && !exported.has(id))
      issues.push({
        address: '',
        facet: 'lock',
        path: id,
        code: MISSING_DEFINITION_RULE,
        rule: MISSING_DEFINITION_RULE,
        messageKey: MISSING_DEFINITION_RULE,
        severity: 'error'
      })
  return issues
}
