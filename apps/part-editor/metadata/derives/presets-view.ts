/**
 * Presets page projection: maps `stores/presets.ts` into Select options, the active preset spec,
 * the name and block cards of the form, rendered preview files, and status text for
 * `/studio/presets`.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { PRESET_BLOCK_KEYS, PRESET_BLOCK_META } from '../helpers/preset-ops.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IPresetsState, IPresetStatus, IPresetStatusKind } from '../stores/presets.ts'
import type { ISelectOption } from '../types.ts'
import type { IPresetBlockKey, IPresetRenderedFile, IPresetSpec } from '../types-ext.ts'

/** Localized studio messages of one locale. */
type IStudioCatalog = (typeof studioMessages)[keyof typeof studioMessages]

/** Message keys of the title and summary of each preset block. */
const PRESET_TEXT_KEYS = {
  shadcn: { title: 'presetTitleShadcn', summary: 'presetSummaryShadcn' },
  tailwind: { title: 'presetTitleTailwind', summary: 'presetSummaryTailwind' },
  vite: { title: 'presetTitleVite', summary: 'presetSummaryVite' },
  tsconfig: { title: 'presetTitleTsconfig', summary: 'presetSummaryTsconfig' },
  oxc: { title: 'presetTitleOxc', summary: 'presetSummaryOxc' },
  packageManager: { title: 'presetTitlePackageManager', summary: 'presetSummaryPackageManager' },
  packageJson: { title: 'presetTitlePackageJson', summary: 'presetSummaryPackageJson' },
  git: { title: 'presetTitleGit', summary: 'presetSummaryGit' },
  partConfig: { title: 'presetTitlePartConfig', summary: 'presetSummaryPartConfig' }
} as const satisfies Record<
  IPresetBlockKey,
  { readonly title: keyof IStudioCatalog; readonly summary: keyof IStudioCatalog }
>

/** Message key of the status line of each preset status kind; `idle` shows no text. */
const PRESET_STATUS_KEYS = {
  loading: 'presetStatusLoading',
  offline: 'presetStatusOffline',
  loaded: 'presetStatusLoaded',
  saving: 'presetStatusSaving',
  previewing: 'presetStatusPreviewing',
  saved: 'presetStatusSaved',
  previewed: 'presetStatusPreviewed',
  local: 'presetStatusLocal'
} as const satisfies Record<Exclude<IPresetStatusKind, 'idle'>, keyof IStudioCatalog>

/** Status line of `status`: its message with `{file}`, `{id}`, `{count}` and `{error}` filled. */
function statusText(status: IPresetStatus, catalog: IStudioCatalog): string {
  if (status.kind === 'idle') return ''
  return catalog[PRESET_STATUS_KEYS[status.kind]]
    .replace('{file}', `${status.id}.preset.json`)
    .replace('{id}', status.id)
    .replace('{count}', String(status.count))
    .replace('{error}', status.error || catalog.presetStatusUnavailable)
}

/** One block card of the form: what it writes, its text, and why its last apply was refused. */
function blockRow(presets: IPresetsState, key: IPresetBlockKey, catalog: IStudioCatalog) {
  /** Saved block, if the preset has one. */
  const block = presets.draft.blocks?.[key]
  /** Refusal of the last apply, empty when there is none. */
  const error = presets.blockErrors[key] ?? ''
  return {
    key,
    title: catalog[PRESET_TEXT_KEYS[key].title],
    outputFile: PRESET_BLOCK_META[key].outputFile,
    summary: catalog[PRESET_TEXT_KEYS[key].summary],
    version: `v${String(block?.version ?? '1.0.0')}`,
    text: presets.blockDrafts[key] ?? JSON.stringify(block ?? { version: '1.0.0' }, null, 2),
    error,
    hasError: error !== '',
    cardTestId: `preset-block-${key}`,
    inputTestId: `preset-block-input-${key}`,
    applyLabel: `${catalog.presetApplyPrefix} ${key}`
  }
}

/** Open file of the preview: the chosen one, else the first rendered file. */
function openFile(
  files: readonly IPresetRenderedFile[],
  activeFile: string
): IPresetRenderedFile | undefined {
  return files.find((file) => file.path === activeFile) ?? files[0]
}

/** Preview rows of the rendered files, the open one shown as the selected button. */
function fileRows(files: readonly IPresetRenderedFile[], openPath: string | undefined) {
  return files.map((file) => ({
    path: file.path,
    variant: file.path === openPath ? 'secondary' : 'outline'
  }))
}

/** Projects preset switcher options, the active preset, the form cards and the files preview. */
export function computePresetsView(stores: {
  readonly presets: IPresetsState
  readonly ui: { readonly locale: 'en' | 'zh' }
}) {
  /** Current presets store snapshot. */
  const p = stores.presets
  /** Localized studio messages. */
  const catalog = studioMessages[normalizeUiLocale(stores.ui.locale)]
  /** Select options for switching between local `.preset.json` templates. */
  const presetOptions: ISelectOption[] = p.presets.map((item) => ({
    value: item.id,
    label: item.name ? `${item.name} (${item.id})` : item.id
  }))
  /** Name the form shows: the typed one, else the saved one. */
  const nameValue = p.nameDraft.edited ? p.nameDraft.text : (p.draft.name ?? '')
  /** File the preview shows. */
  const current = openFile(p.files, p.activeFile)
  /** Status line text; empty while idle. */
  const status = statusText(p.status, catalog)
  /** Active preset under the name the form shows. */
  const namedDraft: IPresetSpec = p.nameDraft.edited ? { ...p.draft, name: nameValue } : p.draft
  return {
    activeId: p.activeId,
    presetOptions,
    draft: p.draft,
    presetId: p.draft.id,
    nameValue,
    namedDraft,
    // Bounded: PRESET_BLOCK_KEYS is the fixed list of 9 preset blocks.
    blockRows: PRESET_BLOCK_KEYS.map((key) => blockRow(p, key, catalog)),
    files: p.files,
    activeFile: p.activeFile,
    fileRows: fileRows(p.files, current?.path),
    fileCountLabel: `${p.files.length} ${catalog.presetFilesCountSuffix}`,
    currentFile:
      current === undefined
        ? undefined
        : {
            path: current.path,
            blockLabel: `${catalog.presetBlockPrefix}: ${current.block || '-'}`,
            content: current.content
          },
    hasCurrentFile: current !== undefined,
    status,
    hasStatus: status !== '',
    loading: p.loading
  }
}

export default defineDerive({
  reads: ['presets', 'ui.locale'],
  compute: 'computePresetsView'
})
