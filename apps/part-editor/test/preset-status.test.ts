/**
 * The presets page status line is localized. The preset effects store what happened (loading,
 * loaded, saving, previewing, saved, previewed, kept locally, offline) with the preset id, file
 * count and server error; the presets view turns it into text in the UI locale.
 */
import { describe, expect, it } from 'vitest'
import { computePresetsView } from '../metadata/derives/presets-view.ts'
import { loadPresets } from '../metadata/effects/load-presets.ts'
import { savePreset } from '../metadata/effects/save-preset.ts'
import { DEFAULT_ECOMMERCE_PRESET } from '../metadata/helpers/preset-ops.ts'
import {
  initial as presetsInitial,
  type IPresetsState,
  type IPresetStatus
} from '../metadata/stores/presets.ts'

/** In-memory store with the `get`/`update` surface effects use. */
class FakeStore<T> {
  /** Current value. */
  #value: T
  /** Creates the store with `value`. */
  constructor(value: T) {
    this.#value = value
  }
  /** Current value. */
  get(): T {
    return this.#value
  }
  /** Replaces the value with `fn(value)`. */
  update(fn: (value: T) => T): void {
    this.#value = fn(this.#value)
  }
}

/** Two rendered files. */
const FILES = [
  { path: 'a.json', content: '{}' },
  { path: 'b.json', content: '{}' }
]

/** Effect context whose dev server answers `save` and `list`. */
function fakeContext(detail: unknown, save: unknown, list: unknown) {
  return {
    detail,
    stores: { presets: new FakeStore<IPresetsState>(presetsInitial) },
    resources: { 'dev-server': { savePreset: async () => save, listPresets: async () => list } }
  }
}

/** Status text of `status` in `locale`. */
function statusText(status: IPresetStatus, locale: 'en' | 'zh') {
  return computePresetsView({ presets: { ...presetsInitial, status }, ui: { locale } }).status
}

describe('preset status', () => {
  it('starts with nothing to say', () => {
    expect([presetsInitial.status, statusText(presetsInitial.status, 'en')]).toEqual([
      { kind: 'idle', id: '', count: 0, error: '' },
      ''
    ])
  })

  it('stores what each preset write did', async () => {
    /** Spec written. */
    const spec = DEFAULT_ECOMMERCE_PRESET
    /** Saves that succeed and that fail, and a preview. */
    const [saved, failed, previewed] = [
      fakeContext({ preset: spec }, { ok: true, files: FILES }, {}),
      fakeContext({ preset: spec }, { ok: false, error: 'disk full' }, {}),
      fakeContext({ preset: spec, save: false }, { ok: true, files: FILES }, {})
    ]
    await savePreset(saved as never)
    await savePreset(failed as never)
    await savePreset(previewed as never)
    /** Client-rendered file count kept by the failed save. */
    const local = failed.stores.presets.get().files.length
    expect([
      saved.stores.presets.get().status,
      failed.stores.presets.get().status,
      previewed.stores.presets.get().status
    ]).toEqual([
      { kind: 'saved', id: spec.id, count: 2, error: '' },
      { kind: 'local', id: spec.id, count: local, error: 'disk full' },
      { kind: 'previewed', id: spec.id, count: 2, error: '' }
    ])
  })

  it('stores what loading did', async () => {
    /** Loads with the server offline and online. */
    const [offline, online] = [
      fakeContext(undefined, {}, {}),
      fakeContext(
        undefined,
        {},
        {
          presets: [{ id: 'shop', name: 'Shop', spec: DEFAULT_ECOMMERCE_PRESET, files: FILES }]
        }
      )
    ]
    await loadPresets(offline as never)
    await loadPresets(online as never)
    expect([offline.stores.presets.get().status, online.stores.presets.get().status]).toEqual([
      { kind: 'offline', id: '', count: 0, error: '' },
      { kind: 'loaded', id: 'shop', count: 2, error: '' }
    ])
  })

  it('says each status in the UI locale', () => {
    /** Statuses of every kind. */
    const statuses: IPresetStatus[] = [
      { kind: 'loading', id: '', count: 0, error: '' },
      { kind: 'offline', id: '', count: 0, error: '' },
      { kind: 'loaded', id: 'shop', count: 3, error: '' },
      { kind: 'saving', id: 'shop', count: 0, error: '' },
      { kind: 'previewing', id: 'shop', count: 0, error: '' },
      { kind: 'saved', id: 'shop', count: 3, error: '' },
      { kind: 'previewed', id: 'shop', count: 3, error: '' },
      { kind: 'local', id: 'shop', count: 3, error: 'disk full' },
      { kind: 'local', id: 'shop', count: 3, error: '' }
    ]
    expect(statuses.map((status) => statusText(status, 'en'))).toEqual([
      'Loading presets…',
      'Using the built-in preset (dev server offline)',
      'Loaded shop.preset.json (3 files)',
      'Saving shop.preset.json…',
      'Previewing shop…',
      'Saved shop.preset.json (3 files)',
      'Preview updated (3 files)',
      'Preview updated locally (disk full)',
      'Preview updated locally (save unavailable)'
    ])
    expect(statuses.map((status) => statusText(status, 'zh'))).toEqual([
      '正在加载预设…',
      '开发服务未连接，使用内置预设',
      '已加载 shop.preset.json（3 个文件）',
      '正在保存 shop.preset.json…',
      '正在预览 shop…',
      '已保存 shop.preset.json（3 个文件）',
      '预览已更新（3 个文件）',
      '仅在本地更新预览（disk full）',
      '仅在本地更新预览（暂时无法保存）'
    ])
  })
})
