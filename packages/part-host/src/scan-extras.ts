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

/** Where the units of one plugin are collected. */
export type IPluginUnitTarget = {
  readonly pluginName: string
  readonly moduleFile: IModuleFileFn
  readonly units: Map<string, IUnit>
  readonly unitFiles: Set<string>
  readonly registry: IMutablePluginRegistry
}

/**
 * Registers each `callee(...)` module of a plugin folder (`hooks/`, `styles/`, `rules/`) as a unit
 * of `kind` named `<plugin>:<id>`. A module that calls another factory is refused.
 */
export function scanPluginUnits(
  dir: string,
  dirName: string,
  kind: 'hook' | 'style' | 'rules',
  callee: string,
  target: IPluginUnitTarget
): void {
  if (!existsSync(dir)) return
  /** Plugin name and collections. */
  const { pluginName, units, unitFiles, registry } = target
  for (const entry of readdirSync(dir)) {
    /** Module of this entry; none for notes and assets. */
    const found = target.moduleFile(dir, entry)
    if (found === undefined) continue
    /** Statically parsed module facts. */
    const facts = readModule(found.file)
    /** Evaluated config. */
    const config = (
      facts.define?.callee === callee ? { kind, ...facts.define.config } : undefined
    ) as IConfig | undefined
    if (config?.kind !== kind) {
      throw createHostError(
        HostErrorCode.INVALID_DEFAULT_EXPORT,
        hostErrorText.invalidDefaultExport(`plugins/${pluginName}/${dirName}/${entry}`, callee)
      )
    }
    /** Canonical qualified unit id `<pluginName>:<id>`. */
    const unitId = found.id.includes(':') ? found.id : `${pluginName}:${found.id}`
    /** Id without the plugin name. */
    const localId = found.id.includes(':') ? found.id.slice(found.id.indexOf(':') + 1) : found.id
    /** Key of the unit. */
    const key = unitKey(kind, unitId)
    /** Unit another plugin registered under this id. */
    const existing = units.get(key)
    if (existing !== undefined && existing.source !== undefined && existing.source !== pluginName) {
      registry.conflicts.push({
        kind,
        id: unitId,
        existingPlugin: existing.source,
        conflictingPlugin: pluginName
      })
    }
    units.set(key, {
      kind,
      id: unitId,
      localId,
      source: pluginName,
      origin: 'plugin',
      file: found.file,
      path: `plugins/${pluginName}/${dirName}/${relative(dir, found.file)}`,
      config,
      exports: facts.exports,
      runtimeImports: facts.runtimeImports,
      ...(facts.defineLoc === undefined ? {} : { defineLoc: facts.defineLoc })
    })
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
