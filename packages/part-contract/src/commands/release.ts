/** Release commands. */
import { defineCommand } from './schema.ts'
import { BOOL, ENV, NOTE, obj, RELEASE_ENTRY, VERSION_REF } from './shapes.ts'

/** Requirement of environment pointer moves. */
const RELEASE = { kind: 'release' } as const
/** `{ release }` output. */
const RELEASE_OUT = obj({ release: RELEASE_ENTRY }, ['release'])

/** Release commands in table order. */
export const releaseCommands = {
  'release.publish': defineCommand({
    name: 'release.publish',
    kind: 'write',
    level: 'project',
    title: 'Publish',
    description:
      'Publishes a version (default the current draft as a checkpoint) to an environment.',
    input: obj({ env: ENV, from: VERSION_REF, note: NOTE }, ['env', 'note']),
    output: RELEASE_OUT,
    requires: RELEASE,
    agent: false,
    invalidates: ['release.history', 'draft.history']
  }),
  'release.promote': defineCommand({
    name: 'release.promote',
    kind: 'write',
    level: 'project',
    title: 'Promote',
    description: 'Moves the release of one environment to another.',
    input: obj({ from: ENV, to: ENV, note: NOTE }, ['from', 'to', 'note']),
    output: RELEASE_OUT,
    requires: RELEASE,
    agent: false,
    invalidates: ['release.history']
  }),
  'release.rollback': defineCommand({
    name: 'release.rollback',
    kind: 'write',
    level: 'project',
    title: 'Roll back',
    description: 'Points an environment at an earlier version.',
    input: obj({ env: ENV, to: VERSION_REF, note: NOTE }, ['env', 'to', 'note']),
    output: RELEASE_OUT,
    requires: RELEASE,
    agent: false,
    invalidates: ['release.history']
  }),
  'release.setPublicRead': defineCommand({
    name: 'release.setPublicRead',
    kind: 'write',
    level: 'project',
    title: 'Set public read',
    description: 'Turns public reading of an environment on or off; no version record.',
    input: obj({ env: ENV, public: BOOL }, ['env', 'public']),
    output: obj({ env: ENV, public: BOOL }, ['env', 'public']),
    requires: { kind: 'project', access: 'publish' },
    agent: false,
    invalidates: ['org.listProjects']
  }),
  'release.history': defineCommand({
    name: 'release.history',
    kind: 'read',
    level: 'project',
    title: 'Release history',
    description: 'Lists releases, promotions and rollbacks.',
    input: obj({ env: ENV }),
    output: RELEASE_ENTRY,
    requires: { kind: 'project', access: 'read' },
    agent: true,
    paged: true
  })
} as const
