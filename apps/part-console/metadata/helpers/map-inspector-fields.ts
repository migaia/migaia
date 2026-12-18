/** Location text and shown-range options of the Project Map item details. */
import { defineHelper } from '@migaia/part-host'
import type { ITianshuSegmentOption } from '@migaia/part-plugin-shadcn'
import { sanitizeLocationPath } from './map-contract.ts'
import { tConsole } from '../messages/console.ts'

/** Extracts sanitized `file[:line]` location string from a matching node detail payload. */
export function resolveNodeLocation(
  dn: Record<string, unknown> | null | undefined,
  matches: boolean
): string | undefined {
  if (!matches || dn == null) return undefined
  const loc = dn.loc as { readonly file?: string; readonly line?: number } | undefined
  const rawFile =
    typeof loc?.file === 'string' ? loc.file : typeof dn.file === 'string' ? dn.file : undefined
  const file = sanitizeLocationPath(rawFile)
  if (file === undefined) return undefined
  const line =
    typeof loc?.line === 'number' ? loc.line : typeof dn.line === 'number' ? dn.line : undefined
  return line !== undefined ? `${file}:${line}` : file
}

/** Choices of how much of the map shows around the selected item, by number of links away. */
export function buildMapDepthOptions(locale: string): readonly ITianshuSegmentOption[] {
  return [
    { id: '0', label: tConsole(locale, 'map.depthAll') },
    { id: '1', label: tConsole(locale, 'map.depthOne') },
    { id: '2', label: tConsole(locale, 'map.depthTwo') },
    { id: '3', label: tConsole(locale, 'map.depthThree') }
  ]
}

export default defineHelper({})
