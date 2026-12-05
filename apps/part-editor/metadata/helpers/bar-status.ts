/**
 * Status side of the top bar: one problem row per scan error line, and the sync status with its
 * phase, timings, dot colour and the text it shows.
 */
import { defineHelper } from '@migaia/part-host'
import type { studioMessages } from '../messages/studio.ts'
import type { IWriteStatus } from '../types.ts'

/** Message catalog of one UI locale. */
type ICatalog = (typeof studioMessages)[keyof typeof studioMessages]

/** Dot colour of each write phase while the project has no problems. */
const PHASE_DOTS = {
  idle: 'bg-emerald-500',
  saved: 'bg-emerald-500',
  writing: 'bg-amber-400',
  error: 'bg-destructive'
} as const

/** Class of the sync status; it takes the free space when no problems button does. */
const SYNC_CLASS =
  'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground'

/** Problem rows of the scan error text: one per non-empty trimmed line. */
export function barProblems(errorText: string, catalog: ICatalog) {
  /** Non-empty error lines. */
  const lines = errorText
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
  return {
    hasProblems: lines.length > 0,
    problemCount: `${lines.length} ${catalog.problemsUnit}`,
    problems: lines.map((message, index) => ({ key: `${index}:${message}`, message }))
  }
}

/** Sync status of write status `status`; problems turn the dot red and give up the free space. */
export function barSync(status: IWriteStatus, hasProblems: boolean, catalog: ICatalog) {
  /** Write phase. */
  const phase = status.phase ?? 'idle'
  /** Text of the phase. */
  const text =
    phase === 'error'
      ? catalog.statusError
      : phase === 'writing'
        ? catalog.statusSaving
        : catalog.statusSaved
  return {
    syncPhase: phase,
    syncWriteMs: status.lastWriteMs === undefined ? '' : String(status.lastWriteMs),
    syncPaintMs: status.paintMs === undefined ? '' : String(status.paintMs),
    syncText: text,
    syncLabel: phase === 'error' && status.error ? status.error : text,
    syncDotClass: `size-1.5 rounded-full ${hasProblems ? PHASE_DOTS.error : PHASE_DOTS[phase]}`,
    syncClass: hasProblems ? SYNC_CLASS : `ml-auto ${SYNC_CLASS}`
  }
}

export default defineHelper({})
