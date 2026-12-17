/**
 * Project-level config files the new-project wizard can add: package registries (`.npmrc`), git
 * settings (`.gitconfig`) and bun's formatter settings (`bunfig.toml`). Each input has a reader
 * that accepts only what the file can express safely and a renderer that writes the file text.
 */

/** One package registry: the default one (no scope) or the registry of one npm scope. */
export type IProjectRegistry = {
  /** Npm scope (`@acme`) the registry serves; the default registry when left out. */
  readonly scope?: string
  /** Registry address, `http://` or `https://`. */
  readonly url: string
  /**
   * Name of the environment variable holding the registry's auth token. Only the name is written; a
   * token itself never enters the project.
   */
  readonly tokenEnv?: string
}

/** One git setting, `section.name` or `section.subsection.name`, and its value. */
export type IProjectGitSetting = { readonly key: string; readonly value: string }

/** Npm scope without or with its `@`: lowercase letters, digits and `-._~`. */
const SCOPE_PATTERN = /^@?[a-z0-9~][a-z0-9._~-]*$/

/** Environment variable name: uppercase letters, digits and `_`, not starting with a digit. */
const ENV_NAME_PATTERN = /^[A-Z_][A-Z0-9_]*$/

/** Git section and variable names: a letter, then letters, digits and `-`. */
const GIT_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9-]*$/

/**
 * `bunfig.toml` of a bun project that formats with `bun fmt`: the same code style as the platform's
 * oxfmt config (no semicolons, single quotes, no trailing commas, LF).
 */
export const BUNFIG_FMT =
  '[fmt]\nsemi = false\nsingleQuote = true\ntrailingComma = "none"\nendOfLine = "lf"\n'

/**
 * `prepare` script that makes git read the project's `.gitconfig`. It runs through node so it works
 * in every shell, and it never fails the install, also outside a git checkout or without git.
 */
export const GIT_INCLUDE_SCRIPT =
  "node -e \"require('node:child_process').spawnSync('git',['config','--local','include.path','../.gitconfig'])\""

/**
 * Registries of a payload, or `undefined` when they are invalid: an http(s) address each, a valid
 * scope at most once, at most one default registry, and token variables that are environment
 * variable names.
 */
export function readRegistries(value: unknown): readonly IProjectRegistry[] | undefined {
  if (!Array.isArray(value)) return undefined
  /** Scopes seen so far; `''` stands for the default registry. */
  const seen = new Set<string>()
  /** Normalized registries. */
  const out: IProjectRegistry[] = []
  for (const raw of value as readonly unknown[]) {
    const registry = readRegistry(raw)
    if (registry === undefined) return undefined
    /** Key of the registry's scope. */
    const key = registry.scope ?? ''
    if (seen.has(key)) return undefined
    seen.add(key)
    out.push(registry)
  }
  return out
}

/** One normalized registry, or `undefined` when `raw` is not a valid one. */
function readRegistry(raw: unknown): IProjectRegistry | undefined {
  if (raw === null || typeof raw !== 'object') return undefined
  const rec = raw as Record<string, unknown>
  const url = normalizedRegistryUrl(rec.url)
  if (url === undefined) return undefined
  /** Scope as written, without its `@`. */
  const scope = typeof rec.scope === 'string' ? rec.scope.trim().replace(/^@/, '') : ''
  if (scope !== '' && !SCOPE_PATTERN.test(scope)) return undefined
  /** Token variable name. */
  const tokenEnv = typeof rec.tokenEnv === 'string' ? rec.tokenEnv.trim() : ''
  if (tokenEnv !== '' && !ENV_NAME_PATTERN.test(tokenEnv)) return undefined
  return {
    url,
    ...(scope !== '' ? { scope: `@${scope}` } : {}),
    ...(tokenEnv !== '' ? { tokenEnv } : {})
  }
}

/** `raw` as an http(s) registry address ending in `/`, or `undefined`. */
function normalizedRegistryUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || !URL.canParse(raw.trim())) return undefined
  const url = new URL(raw.trim())
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined
  if (url.username !== '' || url.password !== '') return undefined
  url.search = ''
  url.hash = ''
  return url.href.endsWith('/') ? url.href : `${url.href}/`
}

/**
 * `bunfig.toml` text of a bun project: the default registry under `[install]`, scoped registries
 * under `[install.scopes]` with a token read from the environment (`$NAME`), and the formatter
 * settings when the project formats with `bun fmt`. Empty when there is nothing to write.
 */
export function renderBunfig(registries: readonly IProjectRegistry[], bunFormat: boolean): string {
  /** File sections. */
  const sections: string[] = []
  /** Default registry, when given. */
  const fallback = registries.find((registry) => registry.scope === undefined)
  if (fallback !== undefined) sections.push(`[install]\nregistry = ${bunRegistryValue(fallback)}\n`)
  /** Scoped registry lines. */
  const scoped: string[] = []
  for (const registry of registries)
    if (registry.scope !== undefined)
      scoped.push(`${JSON.stringify(registry.scope)} = ${bunRegistryValue(registry)}`)
  if (scoped.length > 0) sections.push(`[install.scopes]\n${scoped.join('\n')}\n`)
  if (bunFormat) sections.push(BUNFIG_FMT)
  return sections.join('\n')
}

/** Bunfig value of one registry: its address, or an inline table with the token variable. */
function bunRegistryValue(registry: IProjectRegistry): string {
  if (registry.tokenEnv === undefined) return JSON.stringify(registry.url)
  return `{ url = ${JSON.stringify(registry.url)}, token = "$${registry.tokenEnv}" }`
}

/**
 * `.npmrc` text of `registries`: one `registry=` line each (scoped ones as `@scope:registry=`) and,
 * for a token variable, the `_authToken` line that reads it from the environment.
 */
export function renderNpmrc(registries: readonly IProjectRegistry[]): string {
  /** File lines. */
  const lines: string[] = []
  for (const registry of registries) {
    lines.push(
      `${registry.scope !== undefined ? `${registry.scope}:` : ''}registry=${registry.url}`
    )
    if (registry.tokenEnv !== undefined) {
      lines.push(`${registry.url.replace(/^https?:/, '')}:_authToken=\${${registry.tokenEnv}}`)
    }
  }
  return `${lines.join('\n')}\n`
}

/**
 * Git settings of a payload, or `undefined` when one is invalid: a `section.name` or
 * `section.subsection.name` key and a one-line value.
 */
export function readGitSettings(value: unknown): readonly IProjectGitSetting[] | undefined {
  if (!Array.isArray(value)) return undefined
  /** Normalized settings. */
  const out: IProjectGitSetting[] = []
  for (const raw of value as readonly unknown[]) {
    if (raw === null || typeof raw !== 'object') return undefined
    const rec = raw as Record<string, unknown>
    if (typeof rec.key !== 'string' || typeof rec.value !== 'string') return undefined
    const key = rec.key.trim()
    if (gitKeyParts(key) === undefined || /[\r\n]/.test(rec.value)) return undefined
    out.push({ key, value: rec.value.trim() })
  }
  return out
}

/**
 * Section, subsection and variable of git key `key`, or `undefined` when it is not `section.name` /
 * `section.subsection.name`. The subsection is everything between the first and last dot, as git
 * reads it.
 */
function gitKeyParts(
  key: string
): { readonly section: string; readonly subsection?: string; readonly name: string } | undefined {
  const first = key.indexOf('.')
  const last = key.lastIndexOf('.')
  if (first <= 0 || last === key.length - 1) return undefined
  const section = key.slice(0, first)
  const name = key.slice(last + 1)
  if (!GIT_NAME_PATTERN.test(section) || !GIT_NAME_PATTERN.test(name)) return undefined
  if (first === last) return { section, name }
  const subsection = key.slice(first + 1, last)
  if (subsection === '' || /["\\\r\n]/.test(subsection)) return undefined
  return { section, subsection, name }
}

/**
 * `value` as a git config value: quoted, with `\\` and `"` escaped, when it holds a comment
 * character, a quote, a backslash or edge spaces; as written otherwise.
 */
function gitValue(value: string): string {
  if (!/[#;"\\]|^\s|\s$/.test(value)) return value
  return `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`
}

/**
 * `.gitconfig` text of `settings`, grouped by section in first-seen order (a git config file may
 * repeat a section, so grouping only tidies the output).
 */
export function renderGitConfig(settings: readonly IProjectGitSetting[]): string {
  /** Lines of each section header, in first-seen order. */
  const sections = new Map<string, string[]>()
  for (const setting of settings) {
    const parts = gitKeyParts(setting.key)
    if (parts === undefined) continue
    const header =
      parts.subsection !== undefined
        ? `[${parts.section} "${parts.subsection}"]`
        : `[${parts.section}]`
    let lines = sections.get(header)
    if (lines === undefined) {
      lines = []
      sections.set(header, lines)
    }
    lines.push(`\t${parts.name} = ${gitValue(setting.value)}`)
  }
  /** File lines. */
  const out: string[] = []
  for (const [header, lines] of sections) out.push(header, ...lines)
  return `${out.join('\n')}\n`
}
