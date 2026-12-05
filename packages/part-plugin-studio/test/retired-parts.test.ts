/**
 * Studio parts whose markup moved into editor metadata. Each composed only shadcn controls around
 * state that now lives in the editor's stores, so its folder is gone.
 */
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/** Folder holding one sub-folder per studio part. */
const PARTS_DIR = resolve(import.meta.dirname, '../src/parts')

/** Retired studio part folders. */
const RETIRED_STUDIO_PARTS = [
  'unit-creator',
  'dataset-editor',
  'fragment-params',
  'surface-tokens',
  'advanced-tools',
  'agent-map-panel',
  'boundary-section',
  'preset-block-form',
  'behaviour-code-panel',
  'structure-toolbar',
  'palette-item',
  'palette-group',
  'column-row',
  'column-cell-config',
  'unit-config-panel',
  'state-editor',
  'prop-field-row',
  'page-settings-panel',
  'outline',
  'event-chain-row',
  'event-step-row',
  'layer-extras-section',
  'expressive-inspector',
  'layout-editor',
  'editor-bar',
  'column-header',
  'derive-row',
  'free-box-row',
  'event-add',
  'layouts-list',
  'fragments-list',
  'fragment-editor',
  'inspector-section',
  'theme-token-editor',
  'store-card',
  'preset-preview',
  'sidebar',
  'a11y-editor',
  'asset-picker'
] as const

/** Studio parts no editor, console or example metadata composed; deleted rather than kept as leaves. */
const UNUSED_STUDIO_PARTS = [
  'audit-table',
  'command-bar',
  'library-browser',
  'member-list',
  'release-pipeline',
  'status-badge'
] as const

describe('retired studio parts', () => {
  it('keeps no folder for a part composed in metadata', () => {
    expect(RETIRED_STUDIO_PARTS.filter((part) => existsSync(join(PARTS_DIR, part)))).toEqual([])
  })

  it('keeps no folder for a part no metadata composes', () => {
    expect(UNUSED_STUDIO_PARTS.filter((part) => existsSync(join(PARTS_DIR, part)))).toEqual([])
  })
})
