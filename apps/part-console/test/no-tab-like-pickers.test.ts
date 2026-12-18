/**
 * Value choices must not look like tabs. A segmented control, or a row of pressed buttons, reads as
 * a tab row, so readers expect it to switch a view. The console and editor pick values with radio
 * choices or selects instead, and the controls that do switch a view are real tabs drawn as an
 * underline, never as a filled pill row.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

/** Metadata roots of the two generated apps. */
const ROOTS = [
  new URL('../metadata/', import.meta.url).pathname,
  new URL('../../part-editor/metadata/', import.meta.url).pathname
]

/** Page and fragment JSON files under `dir`, without generated or schema files. */
function metadataFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory())
      return entry.name === '.part' ? [] : metadataFiles(join(dir, entry.name))
    return entry.name.endsWith('.json') && !entry.name.includes('schema')
      ? [join(dir, entry.name)]
      : []
  })
}

/** One placed part. */
type INodeRef = {
  readonly file: string
  readonly id: string
  readonly part: string
  readonly node: Readonly<Record<string, unknown>>
}

/** Collects every placed part of `value` into `out`. */
function collect(value: unknown, file: string, out: INodeRef[]): void {
  if (Array.isArray(value)) {
    for (const item of value) collect(item, file, out)
    return
  }
  if (value === null || typeof value !== 'object') return
  const node = value as Readonly<Record<string, unknown>>
  if (typeof node.part === 'string') {
    out.push({ file, id: String(node.id ?? ''), part: node.part, node })
  }
  for (const child of Object.values(node)) collect(child, file, out)
}

/** Every placed part of both apps. */
function allNodes(): INodeRef[] {
  const out: INodeRef[] = []
  for (const root of ROOTS) {
    for (const file of metadataFiles(root)) {
      collect(JSON.parse(readFileSync(file, 'utf8')), relative(root, file), out)
    }
  }
  return out
}

/**
 * Whether a node binds or sets a pressed state, which draws a button as a toggled tab, or is a
 * `ts-seg-ctl` group, which draws its buttons as one segmented pill row.
 */
function isPressedToggle(node: Readonly<Record<string, unknown>>): boolean {
  const props = (node.props ?? {}) as Record<string, unknown>
  const bind = (node.bind ?? {}) as Record<string, unknown>
  return (
    'ariaPressed' in props ||
    'ariaPressed' in bind ||
    String(node.className ?? '')
      .split(' ')
      .includes('ts-seg-ctl')
  )
}

describe('value pickers', () => {
  it('use no segmented control and no pressed-button row', () => {
    /** Offending controls as `file#id`. */
    const offenders = allNodes()
      .filter(
        (ref) =>
          ref.part === 'shadcn:segmented' ||
          ref.part === 'shadcn:segment' ||
          isPressedToggle(ref.node)
      )
      .map((ref) => `${ref.file}#${ref.id}`)
    expect(offenders).toEqual([])
  })

  it('draw every view-switching tab row as an underline', () => {
    /** Tab rows not drawn as an underline. */
    const pills = allNodes()
      .filter((ref) => ref.part === 'shadcn:tabs-list')
      .filter((ref) => ((ref.node.props ?? {}) as Record<string, unknown>).variant !== 'line')
      .map((ref) => `${ref.file}#${ref.id}`)
    expect(pills).toEqual([])
  })
})
