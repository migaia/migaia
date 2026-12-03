/**
 * Temporary optimistic layout/responsive CSS mirror applied to the same-origin preview iframe ONLY
 * while a `POST /__part/edit` write is in flight, giving 0ms WYSIWYG layout feedback until real
 * Tailwind (`styles.css`) and `node-styles.css` HMR completes and replaces it.
 */
import type { INode, IPage } from '../helpers/types.ts'

/** Marker attribute placed on the temporary `<style>` element inside the preview iframe. */
const OPTIMISTIC_STYLE_ATTR = 'data-studio-optimistic-layout'

/** Media queries matching `@migaia/part-host/src/node-styles.ts` defaults. */
const BREAKPOINT_QUERIES: Readonly<Record<string, string>> = {
  mobile: '(max-width: 639px)',
  tablet: '(min-width: 640px) and (max-width: 1023px)',
  desktop: '(min-width: 1024px)'
}

/** Maps Tailwind align utility suffixes to CSS `align-items` values. */
const ALIGN_CSS: Readonly<Record<string, string>> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  stretch: 'stretch',
  baseline: 'baseline'
}

/** Maps Tailwind justify utility suffixes to CSS `justify-content` values. */
const JUSTIFY_CSS: Readonly<Record<string, string>> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  between: 'space-between',
  around: 'space-around',
  evenly: 'space-evenly'
}

/** Converts a Tailwind spacing scale suffix (`"6"` or `"[24px]"`) to a CSS length (`"24px"`). */
function scaleSuffixToPx(suffix: string): string | undefined {
  if (suffix.startsWith('[') && suffix.endsWith(']')) return suffix.slice(1, -1)
  const num = Number(suffix)
  if (!Number.isFinite(num) || num < 0) return undefined
  return `${num * 4}px`
}

/** Converts layout Tailwind utility tokens in `node.className` into equivalent CSS declarations. */
function baseClassNameToDecls(className: string | undefined): string[] {
  if (!className) return []
  const decls: string[] = []
  for (const tok of className.split(/\s+/)) {
    if (tok === 'flex') decls.push('display: flex;')
    else if (tok === 'grid') decls.push('display: grid;')
    else if (tok === 'block') decls.push('display: block;')
    else if (tok === 'hidden') decls.push('display: none;')
    else if (tok === 'flex-row') decls.push('flex-direction: row;')
    else if (tok === 'flex-col') decls.push('flex-direction: column;')
    else if (tok === 'flex-wrap') decls.push('flex-wrap: wrap;')
    else if (tok === 'flex-nowrap') decls.push('flex-wrap: nowrap;')
    else if (tok.startsWith('gap-')) {
      const px = scaleSuffixToPx(tok.slice(4))
      if (px) decls.push(`gap: ${px};`)
    } else if (tok.startsWith('items-')) {
      const val = ALIGN_CSS[tok.slice(6)]
      if (val) decls.push(`align-items: ${val};`)
    } else if (tok.startsWith('justify-')) {
      const val = JUSTIFY_CSS[tok.slice(8)]
      if (val) decls.push(`justify-content: ${val};`)
    } else if (tok.startsWith('grid-cols-')) {
      const cols = tok.slice(10)
      if (/^\d+$/.test(cols)) decls.push(`grid-template-columns: repeat(${cols}, minmax(0, 1fr));`)
    } else if (tok.startsWith('col-span-')) {
      const span = tok.slice(9)
      if (/^\d+$/.test(span)) decls.push(`grid-column: span ${span};`)
    } else if (tok.startsWith('row-span-')) {
      const span = tok.slice(9)
      if (/^\d+$/.test(span)) decls.push(`grid-row: span ${span};`)
    } else if (tok.startsWith('p-')) {
      const px = scaleSuffixToPx(tok.slice(2))
      if (px) decls.push(`padding: ${px};`)
    } else if (tok.startsWith('m-')) {
      const px = scaleSuffixToPx(tok.slice(2))
      if (px) decls.push(`margin: ${px};`)
    }
  }
  return decls
}

/** Walks `node` in O(N) collecting optimistic base + responsive CSS rules matching `[data-node]`. */
function collectOptimisticBlocks(node: INode, blocks: string[]): void {
  // A layout region's `{ slot }` placeholder child has no id and renders no `[data-node]` element.
  if (typeof node.id !== 'string') return
  const escaped = node.id.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  const sel = `[data-node="${escaped}"]`
  const baseDecls = baseClassNameToDecls(node.className)
  if (baseDecls.length > 0) {
    blocks.push(`${sel} { ${baseDecls.join(' ')} }`)
  }
  if (node.responsive) {
    for (const [bp, spec] of Object.entries(node.responsive)) {
      const query = BREAKPOINT_QUERIES[bp]
      if (!query || !spec) continue
      const decls: string[] = []
      if (spec.hidden === true) decls.push('display: none !important;')
      const l = spec.layout
      if (l?.display) decls.push(`display: ${l.display};`)
      if (l?.direction) decls.push(`flex-direction: ${l.direction};`)
      if (l?.wrap) decls.push(`flex-wrap: ${l.wrap};`)
      if (l?.gap) decls.push(`gap: ${l.gap};`)
      if (l?.align) decls.push(`align-items: ${ALIGN_CSS[l.align] ?? l.align};`)
      if (l?.justify) decls.push(`justify-content: ${JUSTIFY_CSS[l.justify] ?? l.justify};`)
      if (l?.columns) decls.push(`grid-template-columns: ${l.columns};`)
      if (l?.colSpan !== undefined) decls.push(`grid-column: span ${l.colSpan};`)
      if (l?.rowSpan !== undefined) decls.push(`grid-row: span ${l.rowSpan};`)
      if (l?.padding) decls.push(`padding: ${l.padding};`)
      if (l?.margin) decls.push(`margin: ${l.margin};`)
      if (decls.length > 0) {
        blocks.push(`@media ${query} { ${sel} { ${decls.join(' ')} } }`)
      }
    }
  }
  for (const child of node.children ?? []) collectOptimisticBlocks(child, blocks)
}

/** Builds optimistic CSS for `page` while a layout/responsive write is persisting to disk. */
export function buildOptimisticLayoutCss(page: IPage | undefined): string {
  if (!page) return ''
  const blocks: string[] = []
  collectOptimisticBlocks(page.root, blocks)
  return blocks.join('\n')
}

/** Writes or clears the temporary optimistic `<style>` element inside `iframe.contentDocument`. */
export function syncOptimisticPreviewStyle(
  iframe: HTMLIFrameElement | null | undefined,
  css: string
): void {
  const doc = iframe?.contentDocument
  if (!doc?.head) return
  let styleEl = doc.head.querySelector(`style[${OPTIMISTIC_STYLE_ATTR}]`) as HTMLStyleElement | null
  if (css.length === 0) {
    styleEl?.remove()
    return
  }
  if (!styleEl) {
    styleEl = doc.createElement('style')
    styleEl.setAttribute(OPTIMISTIC_STYLE_ATTR, '1')
    doc.head.appendChild(styleEl)
  }
  if (styleEl.textContent !== css) styleEl.textContent = css
}
