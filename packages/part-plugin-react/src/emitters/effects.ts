/**
 * Effect wiring emitter (`framework/react/emitters/effects.ts`): Emits `run_*` effect runners with
 * scoped store injection and direct external `source` handles.
 */
import type { IProject, IUnit } from '@migaia/part-host'
import {
  canonicalStoreId,
  ident,
  isExternalSourceStore,
  RUNTIME_BROWSER,
  RUNTIME_CORE,
  scopedStoresOfEffect,
  spec,
  storeEmitterOf,
  storeScopeOf,
  type Imports
} from '../layer-emitter.ts'

/**
 * `features` line of an effect runner: each declared Feature a plugin provides, imported from its
 * provider module as `feature_<name>`. Declared Features without a provider are left out (the
 * contract check warns about them). Empty when none is provided.
 */
function featureLinesOf(
  project: IProject,
  declared: readonly string[],
  file: string,
  imports: Imports
): string[] {
  /** Entries of the `features` object. */
  const entries: string[] = []
  for (const name of declared) {
    /** Provider of the Feature. */
    const provider = project.pluginRegistry.features.get(name)
    if (provider === undefined) continue
    /** Local name of the imported Feature. */
    const local = `feature_${ident(name)}`
    imports.add(spec(file, provider.modulePath), `${provider.exportName} as ${local}`)
    entries.push(`'${name}': ${local}`)
  }
  return entries.length === 0 ? [] : [`    features: { ${entries.join(', ')} },`]
}

/** Emits effect runner functions into `wiring.ts`. */
export function emitWiringEffects(
  project: IProject,
  effects: readonly IUnit[],
  file: string,
  imports: Imports,
  body: string[]
): void {
  if (effects.length === 0) return
  /** Core runtime import specifier. */
  const coreRuntime = spec(file, RUNTIME_CORE)
  body.push('', '// effects: each run receives only its declared stores and resources')
  for (const u of effects) {
    if (u.config.kind !== 'effect') continue
    const eid = ident(u.id)
    const runAlias = `effect_${eid}`
    imports.add(spec(file, u.file), `${u.config.run} as ${runAlias}`)

    /** Deduplicated list of all stores read or written by this effect. */
    const effectStores: string[] = []
    const seenStores = new Set<string>()
    for (const s of [...u.config.reads, ...u.config.writes]) {
      if (!seenStores.has(s)) {
        seenStores.add(s)
        effectStores.push(s)
      }
    }

    /** Scoped (`page` | `section` | `part`) stores required by this effect. */
    const scopedStores = scopedStoresOfEffect(project, u.id)
    const storeEntries: string[] = []
    for (const s of effectStores) {
      const canonical = canonicalStoreId(project, s)
      const sid = ident(canonical)
      const pluginEmitter = storeEmitterOf(project, canonical)
      if (pluginEmitter !== undefined) {
        storeEntries.push(
          `'${s}': ${pluginEmitter.emitEffectHandle({ file, imports, storeExpr: `store_${sid}` })}`
        )
      } else if (storeScopeOf(project, canonical) !== 'app') {
        storeEntries.push(`'${s}': scoped['${s}']`)
      } else if (isExternalSourceStore(project, canonical)) {
        imports.add(coreRuntime, 'createExternalStoreHandle')
        storeEntries.push(`'${s}': createExternalStoreHandle(store_${sid})`)
      } else {
        storeEntries.push(`'${s}': store_${sid}`)
      }
    }
    const resourceEntries = u.config.resources.map((r) => `'${r}': resource_${ident(r)}`)
    /** `features` line passing the declared Features some plugin provides (none when empty). */
    const featureLines = featureLinesOf(project, u.config.features ?? [], file, imports)
    /** Optional browser scheduling wait prepended when `effect.schedule` is configured. */
    const scheduleCfg = u.config.schedule
    if (scheduleCfg !== undefined) {
      imports.add(spec(file, RUNTIME_BROWSER), 'waitSchedule')
    }
    const asyncPrefix = scheduleCfg !== undefined ? 'async ' : ''
    const waitStmt =
      scheduleCfg !== undefined
        ? `  await waitSchedule(${JSON.stringify(scheduleCfg)})\n  return `
        : '  return '

    if (scopedStores.length === 0) {
      body.push(
        `export const run_${eid} = ${asyncPrefix}(detail?: unknown, signal?: AbortSignal) => {`,
        `${waitStmt}${runAlias}({`,
        '    detail: detail as never,',
        `    stores: { ${storeEntries.join(', ')} },`,
        `    resources: { ${resourceEntries.join(', ')} } as never,`,
        ...featureLines,
        '    raise: raiseAppError,',
        '    signal',
        '  })',
        '}'
      )
    } else {
      imports.add(coreRuntime, 'Store')
      const scopedType = scopedStores
        .map((s) => `readonly '${s}': Store<IState_${ident(canonicalStoreId(project, s))}>`)
        .join('; ')
      body.push(
        `export const run_${eid} = ${asyncPrefix}(detail: unknown, scoped: { ${scopedType} }, signal?: AbortSignal) => {`,
        `${waitStmt}${runAlias}({`,
        '    detail: detail as never,',
        `    stores: { ${storeEntries.join(', ')} },`,
        `    resources: { ${resourceEntries.join(', ')} } as never,`,
        ...featureLines,
        '    raise: raiseAppError,',
        '    signal',
        '  })',
        '}'
      )
    }
  }
}
