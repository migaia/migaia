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
        '    raise: raiseAppError,',
        '    signal',
        '  })',
        '}'
      )
    }
  }
}
