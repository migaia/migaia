/** Draft and history commands. */
import { defineCommand } from './schema.ts'
import {
  ANNOTATION,
  ANNOTATION_OUT,
  arr,
  ANY,
  CONFLICT_SUMMARY,
  DESCRIPTOR_ID,
  DRAFT_DIFF,
  DRAFT_STATE,
  EMPTY,
  HASH,
  HISTORY_ENTRY,
  HISTORY_FILTER,
  ID,
  InputLimit,
  int,
  ISSUES,
  LABEL,
  NOTE,
  obj,
  pat,
  str,
  TEXT,
  TREE_CHANGE_INPUT,
  TREE_CHANGE_RESULT,
  values,
  VERSION_REF
} from './shapes.ts'
import { PROJECT_VERSION_REF_PATTERN, REVISION_REF_PATTERN } from './version.ts'

/** Project read requirement. */
const READ = { kind: 'project', access: 'read' } as const
/** Project write requirement. */
const WRITE = { kind: 'project', access: 'write' } as const
/** Read commands a draft content change invalidates. */
const DRAFT_READS = ['draft.get', 'draft.history'] as const

/** Draft and history commands in table order. */
export const draftCommands = {
  'draft.get': defineCommand({
    name: 'draft.get',
    kind: 'read',
    level: 'project',
    title: 'Draft',
    description:
      'Returns the server-mode working tree state: revision, files, environments and conflicts.',
    input: EMPTY,
    output: obj({ draft: DRAFT_STATE }, ['draft']),
    requires: READ,
    agent: true
  }),
  'draft.save': defineCommand({
    name: 'draft.save',
    kind: 'write',
    level: 'project',
    title: 'Save draft',
    description:
      'Applies file changes to the server-mode working tree; with a label it also names a checkpoint.',
    input: obj({ changes: arr(TREE_CHANGE_INPUT, InputLimit.bulk), note: NOTE, label: LABEL }, [
      'changes'
    ]),
    output: obj({ draftVersion: int(0), checkpoint: TEXT, result: TREE_CHANGE_RESULT }, [
      'draftVersion',
      'result'
    ]),
    requires: WRITE,
    agent: true,
    versioned: true,
    invalidates: [...DRAFT_READS, 'draft.conflicts', 'asset.usages', 'material.usages']
  }),
  'draft.resolve': defineCommand({
    name: 'draft.resolve',
    kind: 'write',
    level: 'project',
    title: 'Resolve conflicts',
    description: 'Resolves merge conflicts by choosing ours, theirs or a given value.',
    input: obj(
      {
        resolutions: arr(
          obj(
            { key: str(), pointer: str(), choice: values(['ours', 'theirs', 'value']), value: ANY },
            ['key', 'pointer', 'choice']
          )
        )
      },
      ['resolutions']
    ),
    output: obj({ draftVersion: int(0), remaining: int(0) }, ['draftVersion', 'remaining']),
    requires: WRITE,
    agent: false,
    versioned: true,
    invalidates: [...DRAFT_READS, 'draft.conflicts']
  }),
  'draft.pin': defineCommand({
    name: 'draft.pin',
    kind: 'write',
    level: 'project',
    title: 'Pin materials',
    description: 'Locks online material revisions in the draft lock table.',
    input: obj(
      { pins: arr(obj({ materialId: DESCRIPTOR_ID, revision: HASH }, ['materialId', 'revision'])) },
      ['pins']
    ),
    output: obj({ draftVersion: int(0), issues: ISSUES }, ['draftVersion', 'issues']),
    requires: WRITE,
    agent: false,
    versioned: true,
    invalidates: [...DRAFT_READS, 'material.usages']
  }),
  'draft.checkpoint': defineCommand({
    name: 'draft.checkpoint',
    kind: 'write',
    level: 'project',
    title: 'Name checkpoint',
    description: 'Creates a named checkpoint record of the current draft.',
    input: obj({ label: LABEL, note: NOTE }, ['label', 'note']),
    output: obj({ checkpoint: TEXT }, ['checkpoint']),
    requires: WRITE,
    agent: true,
    versioned: true,
    invalidates: ['draft.get', 'draft.history']
  }),
  'draft.history': defineCommand({
    name: 'draft.history',
    kind: 'read',
    level: 'project',
    title: 'Draft history',
    description: 'Lists the project timeline: checkpoints, releases and restores.',
    input: obj({ filter: HISTORY_FILTER }),
    output: HISTORY_ENTRY,
    requires: READ,
    agent: true,
    paged: true
  }),
  'draft.diff': defineCommand({
    name: 'draft.diff',
    kind: 'read',
    level: 'project',
    title: 'Draft difference',
    description: 'Returns the content difference between two version references.',
    input: obj({ from: VERSION_REF, to: VERSION_REF }, ['from', 'to']),
    output: obj({ diff: DRAFT_DIFF }, ['diff']),
    requires: READ,
    agent: true
  }),
  'draft.restore': defineCommand({
    name: 'draft.restore',
    kind: 'write',
    level: 'project',
    title: 'Restore version',
    description: 'Restores the draft to a version, keeping a backup checkpoint.',
    input: obj({ ref: VERSION_REF, note: NOTE }, ['ref', 'note']),
    output: obj({ backup: TEXT, restore: TEXT, draftVersion: int(0) }, ['restore', 'draftVersion']),
    requires: WRITE,
    agent: true,
    versioned: true,
    invalidates: [...DRAFT_READS, 'draft.conflicts', 'asset.usages', 'material.usages']
  }),
  'draft.conflicts': defineCommand({
    name: 'draft.conflicts',
    kind: 'read',
    level: 'workspace',
    title: 'Draft conflicts',
    description: 'Lists visible projects of the workspace with unresolved conflicts.',
    input: EMPTY,
    output: CONFLICT_SUMMARY,
    requires: { kind: 'workspace', access: 'read' },
    agent: true,
    paged: true
  }),
  'history.annotate': defineCommand({
    name: 'history.annotate',
    kind: 'write',
    level: 'workspace',
    title: 'Annotate version',
    description:
      'Adds an annotation to a material revision or, with a project, to a project version.',
    input: {
      oneOf: [
        obj({ ref: pat(REVISION_REF_PATTERN), annotation: ANNOTATION }, ['ref', 'annotation']),
        obj({ project: ID, ref: pat(PROJECT_VERSION_REF_PATTERN), annotation: ANNOTATION }, [
          'project',
          'ref',
          'annotation'
        ])
      ]
    },
    output: obj({ annotation: ANNOTATION_OUT }, ['annotation']),
    requires: { kind: 'versionTarget' },
    agent: true,
    invalidates: ['draft.history', 'material.history']
  })
} as const
