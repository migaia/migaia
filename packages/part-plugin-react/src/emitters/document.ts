/**
 * Document & `<head>` metadata emitter (`framework/react/emitters/document.ts`): Merges
 * `project.config.document`, active `layout.config.document`, `page.document`, and `page.title`,
 * resolving any `{ $t: "ns:key", args? }` i18n references reactively via `useT(i18n)` and emitting
 * a single `useEffect(() => applyDocumentHead(...), [...])` inside `Page_<id>`.
 */
import {
  isI18nRef,
  unitKey,
  type IDocumentSpec,
  type IPage,
  type IProject
} from '@migaia/part-host'
import { RUNTIME_BROWSER, RUNTIME_REACT, spec, type IPageEmitCtx } from '../layer-emitter.ts'

/** Merges `project.config.document` -> `layout.config.document` -> `page.document` -> `page.title`. */
function mergeDocumentSpecs(project: IProject, page: IPage): IDocumentSpec | undefined {
  const layoutUnit =
    page.layout !== undefined ? project.units.get(unitKey('layout', page.layout)) : undefined
  const layoutDoc = layoutUnit?.config.kind === 'layout' ? layoutUnit.config.document : undefined
  const sources = [project.config.document, layoutDoc, page.document].filter(
    (d): d is IDocumentSpec => d !== undefined
  )
  if (sources.length === 0 && page.title === undefined) return undefined

  let html: IDocumentSpec['html']
  let head: IDocumentSpec['head']
  let title: IDocumentSpec['title']
  let titleTemplate: IDocumentSpec['titleTemplate']
  const meta: NonNullable<IDocumentSpec['meta']>[number][] = []
  const link: NonNullable<IDocumentSpec['link']>[number][] = []
  const script: NonNullable<IDocumentSpec['script']>[number][] = []

  for (const src of sources) {
    if (src.html !== undefined) {
      html = {
        ...html,
        ...src.html,
        ...(html?.attrs !== undefined || src.html.attrs !== undefined
          ? { attrs: { ...html?.attrs, ...src.html.attrs } }
          : {}),
        ...(html?.data !== undefined || src.html.data !== undefined
          ? { data: { ...html?.data, ...src.html.data } }
          : {}),
        ...(html?.aria !== undefined || src.html.aria !== undefined
          ? { aria: { ...html?.aria, ...src.html.aria } }
          : {})
      }
    }
    if (src.head !== undefined) {
      head = {
        ...head,
        ...src.head,
        ...(head?.attrs !== undefined || src.head.attrs !== undefined
          ? { attrs: { ...head?.attrs, ...src.head.attrs } }
          : {}),
        ...(head?.data !== undefined || src.head.data !== undefined
          ? { data: { ...head?.data, ...src.head.data } }
          : {}),
        ...(head?.aria !== undefined || src.head.aria !== undefined
          ? { aria: { ...head?.aria, ...src.head.aria } }
          : {})
      }
    }
    if (src.title !== undefined) title = src.title
    if (src.titleTemplate !== undefined) titleTemplate = src.titleTemplate
    if (src.meta !== undefined) meta.push(...src.meta)
    if (src.link !== undefined) link.push(...src.link)
    if (src.script !== undefined) script.push(...src.script)
  }

  if (page.title !== undefined && title === undefined) title = page.title

  return {
    ...(html === undefined ? {} : { html }),
    ...(head === undefined ? {} : { head }),
    ...(title === undefined ? {} : { title }),
    ...(titleTemplate === undefined ? {} : { titleTemplate }),
    ...(meta.length === 0 ? {} : { meta }),
    ...(link.length === 0 ? {} : { link }),
    ...(script.length === 0 ? {} : { script })
  }
}

/** Recursively emits a JS expression for a document spec value, turning `$t` into `t(...)`. */
function emitDocValue(value: unknown, state: { needT: boolean }): string {
  if (isI18nRef(value)) {
    state.needT = true
    const args = value.args !== undefined ? `, ${JSON.stringify(value.args)}` : ''
    return `t(${JSON.stringify(value.$t)}${args})`
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => emitDocValue(item, state)).join(', ')}]`
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => `${JSON.stringify(k)}: ${emitDocValue(v, state)}`)
    return `{ ${entries.join(', ')} }`
  }
  return JSON.stringify(value)
}

/**
 * Appends a `useEffect(() => applyDocumentHead(...))` block to `pageLines` whenever the project,
 * active layout, or page declares `document` or `title` metadata.
 */
export function emitPageDocumentEffect(ctx: IPageEmitCtx, page: IPage, pageLines: string[]): void {
  const merged = mergeDocumentSpecs(ctx.project, page)
  if (merged === undefined) return

  const state = { needT: false }
  const expr = emitDocValue(merged, state)
  ctx.imports.add('react', 'useEffect')
  ctx.imports.add(spec(ctx.file, RUNTIME_BROWSER), 'applyDocumentHead')
  if (state.needT) {
    ctx.imports.add(spec(ctx.file, RUNTIME_REACT), 'useT')
    ctx.imports.add(spec(ctx.file, ctx.wiringFile), 'i18n')
    pageLines.unshift('  const t = useT(i18n)')
  }
  const deps = state.needT ? '[t]' : '[]'
  pageLines.push(`  useEffect(() => applyDocumentHead(${expr}), ${deps})`)
}
