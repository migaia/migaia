import { describe, expect, it } from 'vitest'
import {
  CheckpointOrigin,
  EnvironmentName,
  HistoryEntryKind,
  RevisionLifecycle,
  VersionState
} from '../src/commands/index.ts'

describe('version states', () => {
  it('lists the documented names', () => {
    expect(Object.values(VersionState)).toEqual(['draft', 'checkpoint', 'prerelease', 'release'])
    expect(Object.values(CheckpointOrigin)).toEqual([
      'save',
      'named',
      'backup',
      'restore',
      'merge',
      'revise'
    ])
    expect(Object.values(HistoryEntryKind)).toEqual([
      'checkpoint',
      'publish',
      'promote',
      'rollback',
      'restore',
      'activate',
      'deprecate'
    ])
    expect(Object.values(RevisionLifecycle)).toEqual(['draft', 'active'])
    expect(Object.values(EnvironmentName)).toEqual(['dev', 'staging', 'prod'])
  })
})
