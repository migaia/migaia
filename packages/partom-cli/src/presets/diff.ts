/**
 * Non-destructive 3-way preset diff engine (`framework/presets/diff.ts`, Wave 7 D13 / Delivery
 * R13): Compares base snapshots from `.partom-preset-lock.json` against the current files on disk
 * (`ours`) and the freshly rendered target preset (`theirs`) without modifying any file on disk.
 */
import { existsSync, readFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { createHostError, HostErrorCode } from '@migaia/part-host'
import { hostErrorText } from '@migaia/part-host'
import { DEFAULT_PRESETS_DIR, loadPresetSpec, renderPresetFiles, sha256 } from './blocks.ts'
import { PRESET_LOCK_FILENAME } from './init.ts'
import {
  PRESET_BLOCK_NAMES,
  type IPresetBlockName,
  type IPresetDiffEntry,
  type IPresetDiffResult,
  type IPresetDiffStatus,
  type IPresetLockFile,
  type IPresetLockFileSnapshot,
  type IPresetRenderedFile
} from './types.ts'

/** Options accepted by `diffPresetAgainstDir`. */
export type IPresetDiffOptions = {
  readonly presetPath?: string
  readonly targetDir: string
  readonly presetsDir?: string
}

/** Reads and validates `.partom-preset-lock.json` from `absTarget`. */
function readPresetLock(absTarget: string): IPresetLockFile {
  /** Absolute lock file path inside the scaffolded directory. */
  const lockPath = join(absTarget, PRESET_LOCK_FILENAME)
  if (!existsSync(lockPath)) {
    throw createHostError(
      HostErrorCode.PRESET_INVALID,
      hostErrorText.presetInvalid(lockPath, `missing ${PRESET_LOCK_FILENAME}`)
    )
  }
  /** Parsed lock JSON object. */
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(lockPath, 'utf8'))
  } catch (error) {
    throw createHostError(
      HostErrorCode.PRESET_INVALID,
      hostErrorText.presetInvalid(lockPath, 'malformed JSON'),
      error
    )
  }
  const lock = parsed as Partial<IPresetLockFile> | null
  if (lock === null || lock.version !== 1 || typeof lock.presetId !== 'string' || !lock.blocks) {
    throw createHostError(
      HostErrorCode.PRESET_INVALID,
      hostErrorText.presetInvalid(lockPath, 'invalid preset lock schema')
    )
  }
  return lock as IPresetLockFile
}

/** Classifies a single file under 3-way merge semantics (`base`, `ours`, `theirs`). */
function classifyThreeWay(
  baseHash: string | undefined,
  oursHash: string | undefined,
  theirsHash: string | undefined
): IPresetDiffStatus {
  if (baseHash === oursHash && baseHash === theirsHash) return 'unchanged'
  if (oursHash === theirsHash) return 'unchanged'
  if (baseHash === oursHash && baseHash !== theirsHash) return 'updated'
  if (baseHash !== oursHash && baseHash === theirsHash) return 'local-only'
  return 'conflict'
}

/**
 * Computes a read-only 3-way diff between a scaffolded directory's `.partom-preset-lock.json` base
 * snapshot, its current working files (`ours`), and a target preset (`theirs`). Never writes or
 * overwrites any file.
 */
export function diffPresetAgainstDir(options: IPresetDiffOptions): IPresetDiffResult {
  /** Normalized absolute path to the scaffolded target project directory. */
  const absTarget = resolve(options.targetDir)
  /** Base lock file recorded at project initialization time. */
  const lock = readPresetLock(absTarget)
  /** Target preset specification to compare against. */
  const { spec } = loadPresetSpec(
    options.presetPath ?? lock.presetId,
    options.presetsDir ?? DEFAULT_PRESETS_DIR
  )
  /** Rendered files for the target (`theirs`) preset. */
  const theirsFiles = renderPresetFiles(spec, basename(absTarget))
  /** Index of target files keyed by relative path. */
  const theirsByPath = new Map<string, IPresetRenderedFile>()
  for (const file of theirsFiles) theirsByPath.set(file.path, file)

  /** Base file snapshots flattened with their owning block name. */
  const baseByPath = new Map<
    string,
    { readonly block: IPresetBlockName; readonly snap: IPresetLockFileSnapshot }
  >()
  /** Ordered union of all relative file paths across `base` and `theirs`. */
  const allPaths: string[] = []
  /** Dedup set for `allPaths`. */
  const seenPaths = new Set<string>()
  for (const blockName of PRESET_BLOCK_NAMES) {
    const blockEntry = lock.blocks[blockName]
    if (!blockEntry) continue
    for (const [filePath, snap] of Object.entries(blockEntry.files)) {
      baseByPath.set(filePath, { block: blockName, snap })
      if (!seenPaths.has(filePath)) {
        seenPaths.add(filePath)
        allPaths.push(filePath)
      }
    }
  }
  for (const file of theirsFiles) {
    if (!seenPaths.has(file.path)) {
      seenPaths.add(file.path)
      allPaths.push(file.path)
    }
  }

  /** Diff entries accumulated in deterministic order. */
  const entries: IPresetDiffEntry[] = []
  /** Summary counters by 3-way status. */
  let unchanged = 0
  let updated = 0
  let localOnly = 0
  let conflict = 0

  for (const filePath of allPaths) {
    /** Base snapshot entry from lock file, if this file existed in the original preset. */
    const baseRec = baseByPath.get(filePath)
    /** Target file from the new preset, if still generated. */
    const theirsRec = theirsByPath.get(filePath)
    /** Absolute path to the user's current file on disk. */
    const diskPath = join(absTarget, filePath)
    /** Current file contents on disk (`ours`), if present. */
    const oursContent = existsSync(diskPath) ? readFileSync(diskPath, 'utf8') : undefined
    /** SHA-256 of `oursContent` when present. */
    const oursHash = oursContent === undefined ? undefined : sha256(oursContent)
    /** Owning preset block name. */
    const block = theirsRec?.block ?? baseRec?.block ?? 'partConfig'
    /** 3-way classification status. */
    const status = classifyThreeWay(baseRec?.snap.hash, oursHash, theirsRec?.hash)

    if (status === 'unchanged') unchanged += 1
    else if (status === 'updated') updated += 1
    else if (status === 'local-only') localOnly += 1
    else conflict += 1

    entries.push({
      status,
      file: filePath,
      block,
      ...(baseRec === undefined ? {} : { base: baseRec.snap.content }),
      ...(oursContent === undefined ? {} : { ours: oursContent }),
      ...(theirsRec === undefined ? {} : { theirs: theirsRec.content })
    })
  }

  return {
    presetId: spec.id,
    fromVersion: lock.presetVersion,
    toVersion: spec.version,
    targetDir: absTarget,
    summary: { unchanged, updated, localOnly, conflict },
    entries
  }
}
