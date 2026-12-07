/**
 * Status side of the top bar: one problem row per scan error line, and the sync status with its
 * phase, timings, dot colour and the text it shows.
 */
import { defineHelper } from '@migaia/part-host'
import type { studioMessages } from '../messages/studio.ts'
import type { IPage, IWriteStatus } from '../types.ts'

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

/**
 * Start of a graph problem: the page file, then the node id (`pages/orders.json › orders-table`),
 * as the host's graph check writes where a problem is.
 */
const PROBLEM_WHERE = /^(.+?) › ([^\s:›]+)/

/** Page and node a problem line is about, when it names a node of one of `pages`. */
function problemTarget(message: string, pages: readonly IPage[]) {
  /** Page file and node id at the start of the line. */
  const match = PROBLEM_WHERE.exec(message)
  /** Page of the file. */
  const page = match === null ? undefined : pages.find((p) => p.path === match[1])
  return page === undefined ? undefined : { pageId: page.id, nodeId: match?.[2] ?? '' }
}

/**
 * Problem rows of the scan error text: one per non-empty trimmed line; a row about a node of
 * `pages` names its page and node so a click can jump there.
 */
export function barProblems(errorText: string, catalog: ICatalog, pages: readonly IPage[] = []) {
  /** Non-empty error lines. */
  const lines = errorText
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
  return {
    hasProblems: lines.length > 0,
    problemCount: `${lines.length} ${catalog.problemsUnit}`,
    problems: lines.map((message, index) => {
      /** Node the line is about. */
      const target = problemTarget(message, pages)
      return {
        key: `${index}:${message}`,
        message,
        pageId: target?.pageId ?? '',
        nodeId: target?.nodeId ?? '',
        jumpable: target !== undefined,
        plain: target === undefined
      }
    })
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
