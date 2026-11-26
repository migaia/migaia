/** Built-in rule sets of the part contract; every entry of every host and tool uses this list. */
import type { IRuleDefinition } from '../rules.ts'
import { appShellRules } from './app-shell-rules.ts'
import { behaviorRules } from './behavior-rules.ts'
import { dataRules } from './data-rules.ts'
import { granularityRules } from './granularity-rules.ts'
import { hookRules } from './hook-rules.ts'
import { messageRules } from './message-rules.ts'
import { reactHookRules } from './react-hook-rules.ts'
import { metadataRules } from './metadata-rules.ts'
import { requestRules } from './request-rules.ts'
import { layoutRules } from './layout-rules.ts'
import { motionRules } from './motion-rules.ts'
import { securityRules } from './security-rules.ts'
import { stateScheduleRules } from './state-schedule-rules.ts'
import { structureRules } from './structure-rules.ts'

/** All ninety-five built-in rules in a stable order. */
export const builtinRules: readonly IRuleDefinition<unknown>[] = [
  ...structureRules,
  ...behaviorRules,
  ...motionRules,
  ...layoutRules,
  ...dataRules,
  ...securityRules,
  ...metadataRules,
  ...requestRules,
  ...granularityRules,
  ...hookRules,
  ...reactHookRules,
  ...appShellRules,
  ...stateScheduleRules,
  ...messageRules
] as readonly IRuleDefinition<unknown>[]

export { AppShellRule, type IAppShellRule } from './app-shell-rules.ts'
export {
  StateScheduleRule,
  stateScheduleRules,
  type IStateScheduleRule
} from './state-schedule-rules.ts'
export {
  appShellRules,
  behaviorRules,
  dataRules,
  granularityRules,
  hookRules,
  layoutRules,
  messageRules,
  metadataRules,
  motionRules,
  reactHookRules,
  requestRules,
  securityRules,
  structureRules
}
export { DOM_EVENTS } from './tables.ts'
export {
  canAddModifier,
  isBindableDerive,
  isEffectHandler,
  isSubscribableEvent,
  modifierAppliesTo,
  placementAllowed,
  slotAccepts,
  slotAllowsCategory,
  slotAllowsMember,
  slotHasRoom
} from './predicates.ts'
