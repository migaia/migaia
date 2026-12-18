/** Console texts of refusals about projects, materials and delivery (`<= 80` lines). */
import { defineHelper } from '@migaia/part-host'
import type { IConsoleMessageKey } from '../messages/console.ts'

/** Console text key of each service code about projects, materials and delivery. */
export const PROJECT_ERROR_KEYS: Readonly<Record<string, IConsoleMessageKey>> = {
  COMMAND_INPUT_INVALID: 'err.inputInvalid',
  REQUEST_INVALID: 'err.inputInvalid',
  GRANT_INVALID: 'err.inputInvalid',
  ROLE_INVALID: 'err.inputInvalid',
  PRINCIPAL_KIND_INVALID: 'err.inputInvalid',
  VERSION_NOTE_INVALID: 'err.inputInvalid',
  MATERIAL_ID_INVALID: 'err.inputInvalid',
  PROJECT_EXISTS: 'err.projectExists',
  PROJECT_ARCHIVED: 'err.projectArchived',
  VERSION_CONFLICT: 'err.changedElsewhere',
  PROJECT_REVISION_CONFLICT: 'err.changedElsewhere',
  COMMAND_DEADLINE: 'err.timeout',
  ARTIFACT_NOT_FOUND: 'err.itemGone',
  ASSET_NOT_FOUND: 'err.itemGone',
  MATERIAL_NOT_FOUND: 'err.itemGone',
  VERSION_NOT_FOUND: 'err.itemGone',
  VERSION_LABEL_TAKEN: 'err.versionLabelTaken',
  MATERIAL_EXISTS: 'err.materialExists',
  MANIFEST_MISSING: 'err.manifestMissing',
  PUBLISH_REJECTED: 'err.publishRejected',
  POLICY_REFUSED: 'err.policyRefused',
  RULE_LOCKED: 'err.ruleLocked',
  RESOURCE_IMPORT_REJECTED: 'err.resourceImportRejected',
  ASSET_TYPE_UNSUPPORTED: 'err.assetTypeUnsupported',
  ASSET_TOO_LARGE: 'err.assetTooLarge',
  PROJECT_CHECK_FAILED: 'err.projectCheckFailed',
  COPY_FAILED: 'err.copyFailed',
  ENV_UNPUBLISHED: 'err.envUnpublished',
  ENV_NO_PREVIOUS_BUILD: 'err.envNoPreviousBuild',
  BUILD_FAILED: 'err.buildFailed'
}

export default defineHelper({})
