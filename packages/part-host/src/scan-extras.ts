/**
 * Extra scanner helpers for plugin hooks (`hooksDir`), declarative fragments (`fragmentsDir` /
 * `fragments/`), and plugin conflict recording (`framework/scan-extras.ts`).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import type { IConfig } from './define.ts'
import { createHostError, HostErrorCode } from './error-code.ts'
import { indexJsonFilePointers } from './loc.ts'
import type { IMutablePluginRegistry } from './plugin-registry.ts'
import {
  unitKey,
  type IFragmentDefinition,
  type IFragmentUnit,
  type IUnit,
  type IUnitOrigin
} from './scan-types.ts'
import { readModule } from './static-read.ts'
import { hostErrorText } from './text.ts'

/** Module resolution helper signature shared with `scan-plugins.ts`. */
export type IModuleFileFn = (
  folder: string,
  entry: string
) => { readonly id: string; readonly file: string } | undefined

/** Scans a plugin's `hooksDir` (default `'hooks'`) and registers each `defineHook` unit. */
export function scanPluginHooks(
  absDir: string,
  pluginName: string,
  hooksDirName: string,
  moduleFile: IModuleFileFn,
  units: Map<string, IUnit>,
  unitFiles: Set<string>,
  registry: IMutablePluginRegistry
): void {
  /** Absolute path to the plugin's hooks directory. */
  const hooksDir = join(absDir, hooksDirName)
  if (!existsSync(hooksDir)) return
  for (const entry of readdirSync(hooksDir)) {
    const found = moduleFile(hooksDir, entry)
    if (found === undefined) continue
    const facts = readModule(found.file)
    const config = (
      facts.define?.callee === 'defineHook' ? { kind: 'hook', ...facts.define.config } : undefined
    ) as IConfig | undefined
    if (config?.kind !== 'hook') {
      throw createHostError(
        HostErrorCode.INVALID_DEFAULT_EXPORT,
        hostErrorText.invalidDefaultExport(
          `plugins/${pluginName}/${hooksDirName}/${entry}`,
          'defineHook'
        )
      )
    }
    /** Canonical qualified hook id `<pluginName>:<hookId>`. */
    const unitId = found.id.includes(':') ? found.id : `${pluginName}:${found.id}`
    const localId = found.id.includes(':') ? found.id.slice(found.id.indexOf(':') + 1) : found.id
    const key = unitKey('hook', unitId)
    const existing = units.get(key)
    if (existing !== undefined && existing.source !== undefined && existing.source !== pluginName) {
      registry.conflicts.push({
        kind: 'hook',
        id: unitId,
        existingPlugin: existing.source,
        conflictingPlugin: pluginName
      })
    }
    const unit: IUnit = {
      kind: 'hook',
      id: unitId,
      localId,
      source: pluginName,
      origin: 'plugin',
      file: found.file,
      path: `plugins/${pluginName}/${hooksDirName}/${relative(hooksDir, found.file)}`,
      config,
      exports: facts.exports,
      runtimeImports: facts.runtimeImports
    }
    units.set(key, unit)
    unitFiles.add(resolve(found.file))
  }
}

/**
 * Scans a `fragments/` directory (project-local or plugin `fragmentsDir`) for `*.json` fragment
 * definitions.
 */
export function scanFragmentsDir(
  fragmentsDir: string,
  origin: IUnitOrigin,
  source: string | undefined,
  relPrefix: string,
  fragments: Map<string, IFragmentUnit>,
  registry?: IMutablePluginRegistry
): void {
  if (!existsSync(fragmentsDir)) return
  for (const entry of readdirSync(fragmentsDir)) {
    if (!entry.endsWith('.json')) continue
    /** Absolute path to the fragment JSON file. */
    const file = join(fragmentsDir, entry)
    /** Base filename without `.json` extension. */
    const fileId = entry.slice(0, -5)
    /** Parsed fragment JSON definition. */
    const def = JSON.parse(readFileSync(file, 'utf8')) as IFragmentDefinition
    const rawId = typeof def.id === 'string' && def.id.length > 0 ? def.id : fileId
    const localId = rawId.includes(':') ? rawId.slice(rawId.indexOf(':') + 1) : rawId
    const id = source !== undefined && !rawId.includes(':') ? `${source}:${rawId}` : rawId
    const existing = fragments.get(id)
    if (
      existing !== undefined &&
      existing.source !== undefined &&
      source !== undefined &&
      existing.source !== source
    ) {
      registry?.conflicts.push({
        kind: 'fragment',
        id,
        existingPlugin: existing.source,
        conflictingPlugin: source
      })
    }
    fragments.set(id, {
      id,
      localId,
      ...(source === undefined ? {} : { source }),
      origin,
      file,
      path: `${relPrefix}/${entry}`,
      pointerLocs: indexJsonFilePointers(file),
      definition: { ...def, id }
    })
  }
}

/** Resolves a hook unit by qualified id (`hooks-react:id`) or unambiguous local id (`id`). */
export function resolveHookUnit(units: ReadonlyMap<string, IUnit>, ref: string): IUnit | undefined {
  const direct = units.get(unitKey('hook', ref))
  if (direct !== undefined) return direct
  if (ref.includes(':')) return undefined
  let match: IUnit | undefined
  for (const unit of units.values()) {
    if (unit.kind === 'hook' && unit.localId === ref) {
      if (match !== undefined) return undefined
      match = unit
    }
  }
  return match
}
