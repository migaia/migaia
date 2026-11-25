/**
 * Preset specification, lock file, init result, and 3-way diff types (`framework/presets/types.ts`,
 * Wave 7 D13 / Delivery R13).
 */

/** Canonical ordered list of the 9 versioned preset blocks. */
export const PRESET_BLOCK_NAMES = [
  'shadcn',
  'tailwind',
  'vite',
  'tsconfig',
  'oxc',
  'packageManager',
  'packageJson',
  'git',
  'partConfig'
] as const

/** Union of the 9 preset block names. */
export type IPresetBlockName = (typeof PRESET_BLOCK_NAMES)[number]

/** Versioned shadcn/ui configuration block (`components.json`). */
export type IShadcnPresetBlock = {
  readonly version: string
  readonly style?: string
  readonly baseColor?: string
  readonly cssVariables?: boolean
  readonly rsc?: boolean
  readonly iconLibrary?: string
  readonly aliases?: Readonly<Record<string, string>>
}

/** Versioned Tailwind CSS configuration block (`src/index.css`). */
export type ITailwindPresetBlock = {
  readonly version: string
  readonly cssPath?: string
  readonly baseColor?: string
  readonly darkMode?: 'class' | 'media'
  readonly plugins?: readonly string[]
  readonly themeTokens?: Readonly<Record<string, string>>
}

/** Versioned Vite configuration block (`vite.config.ts`). */
export type IVitePresetBlock = {
  readonly version: string
  readonly port?: number
  readonly plugins?: readonly string[]
  readonly alias?: Readonly<Record<string, string>>
  readonly outDir?: string
}

/** Versioned TypeScript configuration block (`tsconfig.json`). */
export type ITsconfigPresetBlock = {
  readonly version: string
  readonly target?: string
  readonly jsx?: string
  readonly strict?: boolean
  readonly paths?: Readonly<Record<string, readonly string[]>>
}

/** Versioned Oxc lint & format block (`.oxlintrc.json` + `.oxfmtrc.json`). */
export type IOxcPresetBlock = {
  readonly version: string
  readonly rules?: Readonly<Record<string, unknown>>
  readonly printWidth?: number
  readonly singleQuote?: boolean
  readonly semi?: boolean
  readonly oxlint?: Readonly<Record<string, unknown>>
  readonly oxfmt?: Readonly<Record<string, unknown>>
}

/** Versioned package manager block (`bunfig.toml` or `pnpm-workspace.yaml`). */
export type IPackageManagerPresetBlock = {
  readonly version: string
  readonly manager: 'bun' | 'pnpm'
  readonly registry?: string
  readonly lockfile?: boolean
  readonly workspacePackages?: readonly string[]
}

/** Versioned `package.json` block. */
export type IPackageJsonPresetBlock = {
  readonly version: string
  readonly name?: string
  readonly private?: boolean
  readonly scripts?: Readonly<Record<string, string>>
  readonly dependencies?: Readonly<Record<string, string>>
  readonly devDependencies?: Readonly<Record<string, string>>
}

/** Versioned git repository initialization block (`.gitignore` + initial commit). */
export type IGitPresetBlock = {
  readonly version: string
  readonly init?: boolean
  readonly initialBranch?: string
  readonly commitMessage?: string
  readonly ignore?: readonly string[]
}

/** Versioned Partom project configuration block (`part.config.ts` + `part.project.json`). */
export type IPartConfigPresetBlock = {
  readonly version: string
  readonly org?: string
  readonly project?: string
  readonly title?: string
  readonly plugins?: readonly string[]
  readonly http?: string
  readonly router?: string
  readonly libraries?: readonly string[] | Readonly<Record<string, string>>
  readonly pluginOptions?: Readonly<Record<string, Readonly<Record<string, unknown>>>>
}

/** All 9 versioned blocks contained in a preset specification. */
export type IPresetBlocks = {
  readonly shadcn: IShadcnPresetBlock
  readonly tailwind: ITailwindPresetBlock
  readonly vite: IVitePresetBlock
  readonly tsconfig: ITsconfigPresetBlock
  readonly oxc: IOxcPresetBlock
  readonly packageManager: IPackageManagerPresetBlock
  readonly packageJson: IPackageJsonPresetBlock
  readonly git: IGitPresetBlock
  readonly partConfig: IPartConfigPresetBlock
}

/** Complete serializable preset specification stored in `*.preset.json`. */
export type IPresetSpec = {
  readonly id: string
  readonly name: string
  readonly description?: string
  readonly version: string
  readonly blocks: IPresetBlocks
}

/** One deterministic file rendered from a preset block. */
export type IPresetRenderedFile = {
  readonly path: string
  readonly block: IPresetBlockName
  readonly blockVersion: string
  readonly content: string
  readonly hash: string
}

/** Per-file snapshot recorded inside `.partom-preset-lock.json` for 3-way diffing. */
export type IPresetLockFileSnapshot = {
  readonly hash: string
  readonly content: string
}

/** Per-block record stored inside `.partom-preset-lock.json`. */
export type IPresetLockBlockEntry = {
  readonly version: string
  readonly files: Readonly<Record<string, IPresetLockFileSnapshot>>
}

/** Lock file written into scaffolded projects (`.partom-preset-lock.json`). */
export type IPresetLockFile = {
  readonly version: 1
  readonly presetId: string
  readonly presetVersion: string
  readonly createdAt: string
  readonly blocks: Readonly<Record<IPresetBlockName, IPresetLockBlockEntry>>
}

/** Lifecycle step name during `initProjectFromPreset`. */
export type IPresetInitStep = 'render' | 'lock' | 'git' | 'install'

/** Outcome of one step during `initProjectFromPreset`. */
export type IPresetInitStepResult = {
  readonly step: IPresetInitStep
  readonly status: 'ok' | 'skipped'
  readonly detail?: string
}

/** Options accepted by `initProjectFromPreset`. */
export type IPresetInitOptions = {
  readonly presetPath: string
  readonly targetDir: string
  readonly presetsDir?: string
  readonly install?: boolean
  readonly failAtStep?: IPresetInitStep
  readonly allowInsideWorkspace?: boolean
}

/** Result returned by `initProjectFromPreset`. */
export type IPresetInitResult = {
  readonly ok: true
  readonly presetId: string
  readonly presetVersion: string
  readonly targetDir: string
  readonly lockFile: string
  readonly files: readonly string[]
  readonly steps: readonly IPresetInitStepResult[]
}

/** 3-way merge classification for one preset-managed file. */
export type IPresetDiffStatus = 'unchanged' | 'updated' | 'local-only' | 'conflict'

/** Per-file 3-way diff entry returned by `diffPresetAgainstDir`. */
export type IPresetDiffEntry = {
  readonly status: IPresetDiffStatus
  readonly file: string
  readonly block: IPresetBlockName
  readonly base?: string
  readonly ours?: string
  readonly theirs?: string
}

/** Full result returned by `diffPresetAgainstDir`. */
export type IPresetDiffResult = {
  readonly presetId: string
  readonly fromVersion: string
  readonly toVersion: string
  readonly targetDir: string
  readonly summary: {
    readonly unchanged: number
    readonly updated: number
    readonly localOnly: number
    readonly conflict: number
  }
  readonly entries: readonly IPresetDiffEntry[]
}
