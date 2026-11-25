/**
 * Version data of the metadata lifecycle: state names, reference grammar, version note and
 * annotation schemas with their pure checks.
 */
import { isDescriptorId } from '../descriptor-id.ts'
import { isContentHash } from '../platform/lock.ts'
import type { IAuthorKind } from '../platform/audit.ts'
import { isRecord } from '../record.ts'
import type { IJsonSchema } from '../types.ts'
import { VersionNoteIssueText } from './text.ts'
import type { ICommandName } from './types.ts'

/** Version states; restoring is an action, not a state. */
export const VersionState = {
  draft: 'draft',
  checkpoint: 'checkpoint',
  prerelease: 'prerelease',
  release: 'release'
} as const
/** One version state. */
export type VersionState = keyof typeof VersionState

/** Why a checkpoint record exists. */
export const CheckpointOrigin = {
  save: 'save',
  named: 'named',
  backup: 'backup',
  restore: 'restore',
  merge: 'merge',
  revise: 'revise'
} as const
/** One checkpoint origin. */
export type CheckpointOrigin = keyof typeof CheckpointOrigin

/** Kinds of history timeline entries. */
export const HistoryEntryKind = {
  checkpoint: 'checkpoint',
  publish: 'publish',
  promote: 'promote',
  rollback: 'rollback',
  restore: 'restore',
  activate: 'activate',
  deprecate: 'deprecate'
} as const
/** One history entry kind. */
export type HistoryEntryKind = keyof typeof HistoryEntryKind

/** Lifecycle of a material revision. */
export const RevisionLifecycle = { draft: 'draft', active: 'active' } as const
/** One revision lifecycle value. */
export type RevisionLifecycle = keyof typeof RevisionLifecycle

/** Project environments; `staging` is the prerelease and `prod` the release. */
export const EnvironmentName = { dev: 'dev', staging: 'staging', prod: 'prod' } as const
/** One environment name. */
export type EnvironmentName = keyof typeof EnvironmentName

/** Change types of a version note. */
export const VersionChangeType = {
  feature: 'feature',
  fix: 'fix',
  content: 'content',
  style: 'style',
  refactor: 'refactor',
  revert: 'revert',
  other: 'other'
} as const
/** One change type. */
export type VersionChangeType = keyof typeof VersionChangeType

/** Note requirement of a command: always, optional, or a title when the save is labelled. */
export const NoteRequirement = {
  required: 'required',
  optional: 'optional',
  requiredWithLabel: 'requiredWithLabel'
} as const
/** One note requirement. */
export type NoteRequirement = keyof typeof NoteRequirement

/** Issue codes of note and annotation checks. */
export const VersionNoteIssueCode = {
  required: 'required',
  type: 'type',
  tooLong: 'tooLong',
  tooShort: 'tooShort',
  tooMany: 'tooMany',
  protocol: 'protocol',
  url: 'url',
  notAllowed: 'notAllowed',
  enum: 'enum'
} as const
/** One issue code. */
export type VersionNoteIssueCode = keyof typeof VersionNoteIssueCode

/** A parsed version reference; `type` discriminates the six forms. */
export type IVersionRef =
  | { readonly type: 'checkpoint'; readonly id: string }
  | { readonly type: 'snapshot'; readonly hash: string }
  | { readonly type: 'env'; readonly env: EnvironmentName }
  | { readonly type: 'release'; readonly env: EnvironmentName; readonly sequence: number }
  | { readonly type: 'label'; readonly label: string }
  | { readonly type: 'revision'; readonly materialId: string; readonly hash: string }

/** Content hash pattern fragment. */
const HASH = 'sha256-[A-Za-z0-9_-]{43}'
/** Environment pattern fragment. */
const ENV = '(?:dev|staging|prod)'
/** Label pattern fragment: 1–64 code points, no `:`, whitespace or control characters. */
const LABEL = '[^\\s:\\p{Cc}]{1,64}'
/** Material id pattern fragment (descriptor id grammar). */
const MATERIAL = '[A-Za-z0-9_.:/-]+@\\d+'
/** Project version forms: checkpoint, snapshot, env, release and label. */
const PROJECT_FORMS = `checkpoint:${HASH}|snapshot:${HASH}|env:${ENV}|release:${ENV}@[1-9][0-9]{0,14}|label:${LABEL}`

/** JSON Schema `pattern` of a label (`u` flag). */
export const LABEL_PATTERN = `^${LABEL}$`
/** JSON Schema `pattern` of a material revision reference only. */
export const REVISION_REF_PATTERN = `^revision:${MATERIAL}#${HASH}$`
/** JSON Schema `pattern` of the five project version forms. */
export const PROJECT_VERSION_REF_PATTERN = `^(?:${PROJECT_FORMS})$`
/** JSON Schema `pattern` of every version reference; accepts the same set as `parseVersionRef`. */
export const VERSION_REF_PATTERN = `^(?:${PROJECT_FORMS}|revision:${MATERIAL}#${HASH})$`

/** Compiled label grammar. */
const LABEL_RE = new RegExp(LABEL_PATTERN, 'u')
/** Compiled release sequence grammar. */
const SEQUENCE_RE = /^[1-9][0-9]{0,14}$/

/** True for an environment name. */
function isEnvironment(text: string): text is EnvironmentName {
  return Object.hasOwn(EnvironmentName, text)
}

/** Parses a `release:` body `<env>@<n>`. */
function parseRelease(body: string): IVersionRef | undefined {
  /** Position of the separator. */
  const at = body.indexOf('@')
  if (at < 0) return undefined
  /** Environment and sequence text. */
  const env = body.slice(0, at)
  const sequence = body.slice(at + 1)
  if (!isEnvironment(env) || !SEQUENCE_RE.test(sequence)) return undefined
  return { type: 'release', env, sequence: Number(sequence) }
}

/** Parses a `revision:` body `<materialId>#<hash>`. */
function parseRevision(body: string): IVersionRef | undefined {
  /** Position of the last separator. */
  const hashAt = body.lastIndexOf('#')
  if (hashAt < 0) return undefined
  /** Material id and hash. */
  const materialId = body.slice(0, hashAt)
  const hash = body.slice(hashAt + 1)
  return isDescriptorId(materialId) && isContentHash(hash)
    ? { type: 'revision', materialId, hash }
    : undefined
}

/** Parses the body of one prefix form. */
function parseBody(prefix: string, body: string): IVersionRef | undefined {
  switch (prefix) {
    case 'checkpoint':
      return isContentHash(body) ? { type: 'checkpoint', id: body } : undefined
    case 'snapshot':
      return isContentHash(body) ? { type: 'snapshot', hash: body } : undefined
    case 'env':
      return isEnvironment(body) ? { type: 'env', env: body } : undefined
    case 'release':
      return parseRelease(body)
    case 'label':
      return LABEL_RE.test(body) ? { type: 'label', label: body } : undefined
    case 'revision':
      return parseRevision(body)
    default:
      return undefined
  }
}

/** Parses a version reference; `undefined` when it matches no form. One linear scan; never throws. */
export function parseVersionRef(text: string): IVersionRef | undefined {
  /** Position of the prefix separator. */
  const colon = text.indexOf(':')
  return colon < 0 ? undefined : parseBody(text.slice(0, colon), text.slice(colon + 1))
}

/** Formats a version reference; the inverse of `parseVersionRef`. */
export function formatVersionRef(ref: IVersionRef): string {
  switch (ref.type) {
    case 'checkpoint':
      return `checkpoint:${ref.id}`
    case 'snapshot':
      return `snapshot:${ref.hash}`
    case 'env':
      return `env:${ref.env}`
    case 'release':
      return `release:${ref.env}@${ref.sequence}`
    case 'label':
      return `label:${ref.label}`
    default:
      return `revision:${ref.materialId}#${ref.hash}`
  }
}

/** One note link. */
export type IVersionLink = { readonly title: string; readonly url: string }
/** Note fields a caller supplies. */
export type IVersionNoteInput = {
  readonly title?: string
  readonly description?: string
  readonly changeType?: VersionChangeType
  readonly tags?: readonly string[]
  readonly links?: readonly IVersionLink[]
}
/** Stored note; origin fields are written by the server. */
export type IVersionNote = IVersionNoteInput & {
  readonly author: string
  readonly authorKind: IAuthorKind
  readonly createdAt: string
}
/** One note or annotation issue. */
export type IVersionNoteIssue = {
  readonly path: string
  readonly code: VersionNoteIssueCode
  readonly message: string
}

/** Fixed note limits. */
const NoteLimit = {
  title: 120,
  description: 8000,
  tags: 16,
  tagInput: 64,
  tag: 40,
  links: 8,
  linkTitle: 120,
  url: 2048
} as const

/** Tag list schema shared by notes and annotations; 64 is the input bound, 16 after dedup. */
const TAGS_SCHEMA = {
  type: 'array',
  maxItems: NoteLimit.tagInput,
  items: { type: 'string', minLength: 1, maxLength: NoteLimit.tag }
} as const

/** JSON Schema of a version note input; consistent with `validateVersionNote`. */
export const VERSION_NOTE_JSON_SCHEMA: IJsonSchema = Object.freeze({
  type: 'object',
  properties: {
    title: { type: 'string', maxLength: NoteLimit.title },
    description: { type: 'string', maxLength: NoteLimit.description },
    changeType: { type: 'string', enum: Object.values(VersionChangeType) },
    tags: TAGS_SCHEMA,
    links: {
      type: 'array',
      maxItems: NoteLimit.links,
      items: {
        type: 'object',
        properties: {
          title: { type: 'string', minLength: 1, maxLength: NoteLimit.linkTitle },
          url: { type: 'string', maxLength: NoteLimit.url, pattern: '^https:' }
        },
        required: ['title', 'url'],
        additionalProperties: false
      }
    }
  },
  additionalProperties: false
})

/** Note requirement per command. */
export const VERSION_NOTE_POLICY: Readonly<Partial<Record<ICommandName, NoteRequirement>>> =
  Object.freeze({
    'draft.save': 'requiredWithLabel',
    'draft.checkpoint': 'required',
    'draft.restore': 'required',
    'material.revise': 'required',
    'material.restore': 'required',
    'material.activate': 'required',
    'material.deprecate': 'required',
    'release.publish': 'required',
    'release.promote': 'required',
    'release.rollback': 'required',
    'asset.replace': 'required'
  })

/** Collector of issues of one check. */
type IIssueList = IVersionNoteIssue[]

/** Appends one issue with its message. */
function push(issues: IIssueList, path: string, code: VersionNoteIssueCode): void {
  issues.push({ path, code, message: VersionNoteIssueText[code] })
}

/** Number of code points of a string. */
function codePoints(text: string): number {
  /** Counted code points. */
  let count = 0
  for (const _ of text) count += 1
  return count
}

/** Checks a string field's type and maximum length; returns the string or undefined. */
function checkText(
  issues: IIssueList,
  value: unknown,
  path: string,
  max: number
): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string') return void push(issues, path, 'type')
  if (codePoints(value) > max) push(issues, path, 'tooLong')
  return value
}

/** Checks a tag list: item types and lengths, input bound and deduplicated count. */
function checkTags(issues: IIssueList, value: unknown, path: string): readonly string[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) {
    push(issues, path, 'type')
    return []
  }
  /** Distinct tags. */
  const distinct = new Set<string>()
  value.forEach((tag, index) => {
    if (typeof tag !== 'string') return push(issues, `${path}.${index}`, 'type')
    if (tag === '') push(issues, `${path}.${index}`, 'tooShort')
    else if (codePoints(tag) > NoteLimit.tag) push(issues, `${path}.${index}`, 'tooLong')
    distinct.add(tag)
  })
  if (distinct.size > NoteLimit.tags || value.length > NoteLimit.tagInput)
    push(issues, path, 'tooMany')
  return [...distinct]
}

/** Checks one link. */
function checkLink(issues: IIssueList, link: unknown, path: string): void {
  if (!isRecord(link)) return push(issues, path, 'type')
  for (const key of Object.keys(link))
    if (key !== 'title' && key !== 'url') push(issues, `${path}.${key}`, 'notAllowed')
  if (link.title === undefined) push(issues, `${path}.title`, 'required')
  else if (checkText(issues, link.title, `${path}.title`, NoteLimit.linkTitle) === '')
    push(issues, `${path}.title`, 'tooShort')
  if (link.url === undefined) return push(issues, `${path}.url`, 'required')
  /** URL text, when it is a string. */
  const url = checkText(issues, link.url, `${path}.url`, NoteLimit.url)
  if (url !== undefined) checkUrl(issues, url, `${path}.url`)
}

/** Parses a link address: unparsable is `url`, a protocol other than `https:` is `protocol`. */
function checkUrl(issues: IIssueList, url: string, path: string): void {
  /** Parsed address, if any. */
  let parsed: URL | undefined
  try {
    parsed = new URL(url)
  } catch {
    // An unparsable address is reported as an issue, not swallowed.
    parsed = undefined
  }
  if (parsed === undefined) push(issues, path, url.startsWith('https:') ? 'url' : 'protocol')
  else if (parsed.protocol !== 'https:') push(issues, path, 'protocol')
}

/** Checks the link list. */
function checkLinks(issues: IIssueList, value: unknown): void {
  if (value === undefined) return
  if (!Array.isArray(value)) return push(issues, 'links', 'type')
  if (value.length > NoteLimit.links) push(issues, 'links', 'tooMany')
  value.forEach((link, index) => checkLink(issues, link, `links.${index}`))
}

/** Note keys `validateVersionNote` accepts; five fixed keys. */
const NOTE_KEYS: ReadonlySet<string> = new Set([
  'title',
  'description',
  'changeType',
  'tags',
  'links'
])

/**
 * Every problem of a version note, without stopping at the first: types, lengths, enum, tag and
 * link limits, link protocol and parsing, and fields outside the table (including the
 * server-written origin fields). `titleRequired` makes a missing or blank title an issue. Linear in
 * the note size; never throws.
 */
export function validateVersionNote(
  value: unknown,
  options?: { readonly titleRequired?: boolean }
): readonly IVersionNoteIssue[] {
  /** Collected issues. */
  const issues: IIssueList = []
  if (!isRecord(value)) {
    push(issues, '', 'type')
    return issues
  }
  for (const key of Object.keys(value)) if (!NOTE_KEYS.has(key)) push(issues, key, 'notAllowed')
  /** Title text, when it is a string. */
  const title = checkText(issues, value.title, 'title', NoteLimit.title)
  if (
    options?.titleRequired === true &&
    (title ?? '').trim() === '' &&
    typeof value.title !== 'number'
  ) {
    if (value.title === undefined || typeof value.title === 'string')
      push(issues, 'title', 'required')
  }
  checkText(issues, value.description, 'description', NoteLimit.description)
  if (value.changeType !== undefined && !Object.hasOwn(VersionChangeType, String(value.changeType)))
    push(issues, 'changeType', 'enum')
  checkTags(issues, value.tags, 'tags')
  checkLinks(issues, value.links)
  return issues
}

/** Note with a trimmed title and tags deduplicated in first-occurrence order; other fields as given. */
export function normalizeVersionNote(note: IVersionNoteInput): IVersionNoteInput {
  return {
    ...note,
    ...(note.title === undefined ? {} : { title: note.title.trim() }),
    ...(note.tags === undefined ? {} : { tags: [...new Set(note.tags)] })
  }
}

/** Annotation fields a caller supplies. */
export type IVersionAnnotationInput = { readonly text?: string; readonly tags?: readonly string[] }
/** Stored annotation of a version reference; origin fields are written by the server. */
export type IVersionAnnotation = IVersionAnnotationInput & {
  readonly ref: string
  readonly author: string
  readonly authorKind: IAuthorKind
  readonly createdAt: string
}

/** JSON Schema of an annotation input; consistent with `validateAnnotation`. */
export const ANNOTATION_JSON_SCHEMA: IJsonSchema = Object.freeze({
  type: 'object',
  properties: { text: { type: 'string', maxLength: NoteLimit.description }, tags: TAGS_SCHEMA },
  additionalProperties: false
})

/**
 * Every problem of an annotation: text length, tags as in notes, fields outside `text` and `tags`,
 * and `required` at `''` when the trimmed text and the deduplicated tags are both empty.
 */
export function validateAnnotation(value: unknown): readonly IVersionNoteIssue[] {
  /** Collected issues. */
  const issues: IIssueList = []
  if (!isRecord(value)) {
    push(issues, '', 'type')
    return issues
  }
  for (const key of Object.keys(value))
    if (key !== 'text' && key !== 'tags') push(issues, key, 'notAllowed')
  /** Text and tags. */
  const text = checkText(issues, value.text, 'text', NoteLimit.description)
  const tags = checkTags(issues, value.tags, 'tags')
  if ((text ?? '').trim() === '' && tags.length === 0 && issues.length === 0)
    push(issues, '', 'required')
  return issues
}

/** Effective tags of a version: note tags then annotation tags, first occurrence each; one pass. */
export function effectiveTags(
  note: IVersionNoteInput,
  annotations: readonly IVersionAnnotationInput[]
): readonly string[] {
  /** Tags seen in order. */
  const seen = new Set<string>(note.tags ?? [])
  for (const annotation of annotations) for (const tag of annotation.tags ?? []) seen.add(tag)
  return [...seen]
}
