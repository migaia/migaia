/**
 * Atomic preset project initializer (`framework/presets/init.ts`): Renders all 9 versioned blocks
 * into a brand-new target directory, writes `.partom-preset-lock.json`, initializes a local git
 * repository with explicit author identity, skips install unless `--install` is passed, and rolls
 * back (removes the entire target directory) if ANY step fails.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { createHostError, HostErrorCode } from '@migaia/part-host'
import { hostErrorText } from '@migaia/part-host'
import {
  buildPresetLock,
  DEFAULT_PRESETS_DIR,
  loadPresetSpec,
  renderPresetFiles
} from './blocks.ts'
import type {
  IPresetInitOptions,
  IPresetInitResult,
  IPresetInitStep,
  IPresetInitStepResult
} from './types.ts'
import { createPartCliError, PartCliText } from '../errors.ts'
import { PartCliErrorCode } from '../error-code.ts'

/** POC workspace root directory guarded against accidental nested `git init`. */
const POC_WORKSPACE_ROOT = resolve(import.meta.dirname, '../..')

/** Lock file name written to every scaffolded project root. */
export const PRESET_LOCK_FILENAME = '.partom-preset-lock.json'

/** Runs a child command synchronously inside `cwd` and throws a descriptive error on non-zero exit. */
function runSubcommand(command: string, args: readonly string[], cwd: string): void {
  /** Spawn execution outcome. */
  const outcome = spawnSync(command, args, { cwd, encoding: 'utf8' })
  if (outcome.error !== undefined) throw outcome.error
  if (outcome.status !== 0) {
    /** Combined stderr/stdout failure detail. */
    const detail = (
      outcome.stderr ||
      outcome.stdout ||
      `exit code ${String(outcome.status)}`
    ).trim()
    throw createPartCliError(
      PartCliErrorCode.presetStepFailed,
      PartCliText.presetStepFailed(`${command} ${args.join(' ')}`, detail)
    )
  }
}

/** True when `absTarget` lies inside `POC_WORKSPACE_ROOT`. */
function isInsidePocWorkspace(absTarget: string): boolean {
  return absTarget === POC_WORKSPACE_ROOT || absTarget.startsWith(`${POC_WORKSPACE_ROOT}/`)
}

/**
 * Scaffolds a new project directory from a 9-block preset with full atomic rollback on any error.
 * Runs `git init` + initial commit inside `targetDir` using explicit Partom author flags so it
 * never depends on global git configuration.
 */
export function initProjectFromPreset(options: IPresetInitOptions): IPresetInitResult {
  /** Normalized absolute target directory path. */
  const absTarget = resolve(options.targetDir)
  if (!options.allowInsideWorkspace && isInsidePocWorkspace(absTarget)) {
    throw createHostError(
      HostErrorCode.PRESET_TARGET_INVALID,
      hostErrorText.presetTargetInvalid(
        absTarget,
        'target directory must be outside the POC workspace'
      )
    )
  }
  if (existsSync(absTarget)) {
    throw createHostError(
      HostErrorCode.PRESET_TARGET_INVALID,
      hostErrorText.presetTargetInvalid(absTarget, 'target directory already exists')
    )
  }
  /** Loaded and validated preset specification. */
  const { spec } = loadPresetSpec(options.presetPath, options.presetsDir ?? DEFAULT_PRESETS_DIR)
  /** Rendered files for all 9 blocks. */
  const rendered = renderPresetFiles(spec, basename(absTarget))
  /** Executed step outcomes recorded in order. */
  const steps: IPresetInitStepResult[] = []
  /** Active step tracked for rollback diagnostics. */
  let currentStep: IPresetInitStep = 'render'

  mkdirSync(absTarget, { recursive: true })
  try {
    currentStep = 'render'
    if (options.failAtStep === 'render')
      throw createPartCliError(
        PartCliErrorCode.presetStepFailed,
        PartCliText.presetStepFailed('render', 'forced failure')
      )
    for (const file of rendered) {
      /** Absolute destination path for this rendered block file. */
      const dest = join(absTarget, file.path)
      mkdirSync(dirname(dest), { recursive: true })
      writeFileSync(dest, file.content)
    }
    steps.push({ step: 'render', status: 'ok', detail: `${rendered.length} files` })

    currentStep = 'lock'
    if (options.failAtStep === 'lock')
      throw createPartCliError(
        PartCliErrorCode.presetStepFailed,
        PartCliText.presetStepFailed('lock', 'forced failure')
      )
    /** Lock file path inside `absTarget`. */
    const lockFile = join(absTarget, PRESET_LOCK_FILENAME)
    /** Lock file payload storing base block versions, hashes, and snapshots. */
    const lockPayload = buildPresetLock(spec, rendered)
    writeFileSync(lockFile, `${JSON.stringify(lockPayload, null, 2)}\n`)
    steps.push({ step: 'lock', status: 'ok', detail: PRESET_LOCK_FILENAME })

    currentStep = 'git'
    if (options.failAtStep === 'git')
      throw createPartCliError(
        PartCliErrorCode.presetStepFailed,
        PartCliText.presetStepFailed('git', 'forced failure')
      )
    if (spec.blocks.git.init === false) {
      steps.push({ step: 'git', status: 'skipped', detail: 'git.init is false' })
    } else {
      /** Configured initial git branch name (default `'main'`). */
      const branch = spec.blocks.git.initialBranch ?? 'main'
      /** Configured initial commit message. */
      const message =
        spec.blocks.git.commitMessage ?? `chore: initialize from preset ${spec.id}@${spec.version}`
      runSubcommand('git', ['init', '-b', branch], absTarget)
      runSubcommand('git', ['add', '-A'], absTarget)
      runSubcommand(
        'git',
        ['-c', 'user.name=Partom', '-c', 'user.email=partom@local', 'commit', '-m', message],
        absTarget
      )
      steps.push({ step: 'git', status: 'ok', detail: `initialized branch ${branch}` })
    }

    currentStep = 'install'
    if (options.failAtStep === 'install')
      throw createPartCliError(
        PartCliErrorCode.presetStepFailed,
        PartCliText.presetStepFailed('install', 'forced failure')
      )
    if (options.install === true) {
      /** Package manager binary selected by the `packageManager` block. */
      const manager = spec.blocks.packageManager.manager
      runSubcommand(manager, ['install'], absTarget)
      steps.push({ step: 'install', status: 'ok', detail: `${manager} install` })
    } else {
      steps.push({ step: 'install', status: 'skipped', detail: '--install not passed' })
    }

    return {
      ok: true,
      presetId: spec.id,
      presetVersion: spec.version,
      targetDir: absTarget,
      lockFile,
      files: rendered.map((f) => f.path),
      steps
    }
  } catch (error) {
    rmSync(absTarget, { recursive: true, force: true })
    throw createHostError(
      HostErrorCode.PRESET_INIT_FAILED,
      hostErrorText.presetInitFailed(
        currentStep,
        absTarget,
        error instanceof Error ? error.message : String(error)
      ),
      error
    )
  }
}
