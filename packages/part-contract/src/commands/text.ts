/** English messages of version note and annotation issues; catalog-org returns them as `message`. */
import type { VersionNoteIssueCode } from './version.ts'

/**
 * Message per issue code. Stable contract text: the catalog response body `{ path, message }` shows
 * it to authors, so changes are visible API changes.
 */
export const VersionNoteIssueText: Readonly<Record<VersionNoteIssueCode, string>> = {
  required: 'a value is required here',
  type: 'the value has the wrong type',
  tooLong: 'the value is too long',
  tooShort: 'the value is too short',
  tooMany: 'there are too many items',
  protocol: 'links must use https',
  url: 'the link is not a valid URL',
  notAllowed: 'this field is not allowed; the server writes origin fields',
  enum: 'the value is not one of the allowed values'
}

/** Schema descriptions that state input rules a pattern cannot express. */
export const CommandSchemaText = {
  /** `org.deleteProject.confirm`. */
  deleteConfirm: 'must equal the project id',
  /** `org.listProjects.includeArchived`. */
  includeArchived: 'include archived projects; defaults to false',
  /** `org.listProjects.deleted`. */
  deleted: 'list only projects waiting to be purged',
  /** `auth.inviteInfo.token`. */
  inviteToken: 'any token text; malformed tokens yield status unknown',
  /** `org.setRuleSeverity`. */
  ruleSeverity: 'only rules that rules.list reports as adjustable'
} as const
