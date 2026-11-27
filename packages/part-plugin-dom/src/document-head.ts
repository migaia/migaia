/**
 * Declarative document & `<head>` runtime manager (`@migaia/part-plugin-dom`): Applies `<html>`,
 * `<head>`, `<title>`, `<meta>`, `<link>`, and `<script>` metadata with full `attrs`, `data-*`
 * (dataset), and `aria-*` support, restoring previous state and removing mounted elements cleanly
 * on unmount.
 */

/** Primitive attribute value accepted at runtime after i18n resolution. */
export type IRuntimeAttrValue = string | number | boolean

/** Shared runtime `attrs`, `data`, and `aria` payload for any document/head tag. */
export type IRuntimeTagAttrs = {
  readonly attrs?: Readonly<Record<string, IRuntimeAttrValue>>
  readonly data?: Readonly<Record<string, IRuntimeAttrValue>>
  readonly aria?: Readonly<Record<string, IRuntimeAttrValue>>
}

/** Runtime `<html>` specification. */
export type IRuntimeHtmlSpec = IRuntimeTagAttrs & {
  readonly lang?: string
  readonly dir?: string
  readonly className?: string
}

/** Runtime `<title>` specification. */
export type IRuntimeTitleSpec = string | (IRuntimeTagAttrs & { readonly text: string })

/** Runtime `<meta>` specification. */
export type IRuntimeMetaSpec = IRuntimeTagAttrs & {
  readonly key?: string
  readonly name?: string
  readonly property?: string
  readonly httpEquiv?: string
  readonly charset?: string
  readonly content?: string
}

/** Runtime `<link>` specification. */
export type IRuntimeLinkSpec = IRuntimeTagAttrs & {
  readonly key?: string
  readonly rel?: string
  readonly href?: string
  readonly as?: string
  readonly type?: string
  readonly media?: string
  readonly sizes?: string
  readonly crossOrigin?: string
  readonly integrity?: string
}

/** Runtime `<script>` specification. */
export type IRuntimeScriptSpec = IRuntimeTagAttrs & {
  readonly key?: string
  readonly src?: string
  readonly type?: string
  readonly async?: boolean
  readonly defer?: boolean
  readonly crossOrigin?: string
  readonly integrity?: string
  readonly noModule?: boolean
  readonly text?: string
}

/** Resolved runtime document & `<head>` specification applied by `applyDocumentHead`. */
export type IRuntimeDocumentSpec = {
  readonly html?: IRuntimeHtmlSpec
  readonly head?: IRuntimeTagAttrs
  readonly title?: IRuntimeTitleSpec
  /** Optional title template (e.g. `'%s(天枢)'`) applied around resolved `title` text. */
  readonly titleTemplate?: string
  readonly meta?: readonly IRuntimeMetaSpec[]
  readonly link?: readonly IRuntimeLinkSpec[]
  readonly script?: readonly IRuntimeScriptSpec[]
}

/** Snapshot of one attribute modified on an existing DOM element for deterministic cleanup. */
type IAttrRestore = {
  readonly el: Element
  readonly name: string
  readonly prev: string | null
}

/** Applies one attribute value (`false` removes, `true` sets empty string, else stringified). */
function setNormalizedAttr(
  el: Element,
  name: string,
  value: IRuntimeAttrValue,
  restores?: IAttrRestore[]
): void {
  if (restores !== undefined) {
    restores.push({ el, name, prev: el.getAttribute(name) })
  }
  if (value === false) {
    el.removeAttribute(name)
  } else if (value === true) {
    el.setAttribute(name, '')
  } else {
    el.setAttribute(name, String(value))
  }
}

/** Applies `attrs`, `data` (`data-*`), and `aria` (`role` or `aria-*`) onto a DOM element. */
function applyTagAttrs(el: Element, spec: IRuntimeTagAttrs, restores?: IAttrRestore[]): void {
  for (const [k, v] of Object.entries(spec.attrs ?? {})) {
    setNormalizedAttr(el, k, v, restores)
  }
  for (const [k, v] of Object.entries(spec.data ?? {})) {
    setNormalizedAttr(el, `data-${k}`, v, restores)
  }
  for (const [k, v] of Object.entries(spec.aria ?? {})) {
    setNormalizedAttr(el, k === 'role' ? 'role' : `aria-${k}`, v, restores)
  }
}

/**
 * Applies declarative `html`, `head`, `title`, `meta`, `link`, and `script` metadata to the active
 * `document` and returns a disposer that restores attributes and removes mounted head elements.
 */
export function applyDocumentHead(spec: IRuntimeDocumentSpec): () => void {
  if (typeof document === 'undefined') return () => {}

  /** Attribute snapshots to restore on unmount in reverse order. */
  const restores: IAttrRestore[] = []
  /** Class tokens added to `<html>` to remove on unmount. */
  const addedHtmlClasses: string[] = []
  /** Head elements created and appended during this mount. */
  const createdElements: Element[] = []
  /** Previous document title when overridden. */
  let prevTitle: string | undefined

  const htmlEl = document.documentElement
  if (spec.html !== undefined && htmlEl !== null) {
    if (spec.html.lang !== undefined) setNormalizedAttr(htmlEl, 'lang', spec.html.lang, restores)
    if (spec.html.dir !== undefined) setNormalizedAttr(htmlEl, 'dir', spec.html.dir, restores)
    applyTagAttrs(htmlEl, spec.html, restores)
    if (spec.html.className !== undefined) {
      for (const token of spec.html.className.split(/\s+/)) {
        if (token.length === 0 || htmlEl.classList.contains(token)) continue
        htmlEl.classList.add(token)
        addedHtmlClasses.push(token)
      }
    }
  }

  const headEl = document.head
  if (spec.head !== undefined && headEl !== null) {
    applyTagAttrs(headEl, spec.head, restores)
  }

  if (spec.title !== undefined && headEl !== null) {
    prevTitle = document.title
    const rawText = typeof spec.title === 'string' ? spec.title : spec.title.text
    const text =
      spec.titleTemplate !== undefined
        ? spec.titleTemplate.includes('%s')
          ? spec.titleTemplate.replace('%s', rawText)
          : `${rawText}${spec.titleTemplate}`
        : rawText
    document.title = text
    if (typeof spec.title !== 'string') {
      let titleEl = headEl.querySelector('title')
      if (titleEl === null) {
        titleEl = document.createElement('title')
        titleEl.textContent = text
        headEl.appendChild(titleEl)
        createdElements.push(titleEl)
      }
      applyTagAttrs(titleEl, spec.title, restores)
    }
  }

  if (headEl !== null) {
    for (const meta of spec.meta ?? []) {
      const el = document.createElement('meta')
      el.setAttribute('data-part-head', '1')
      if (meta.key !== undefined) el.setAttribute('data-part-head-key', meta.key)
      if (meta.charset !== undefined) el.setAttribute('charset', meta.charset)
      if (meta.name !== undefined) el.setAttribute('name', meta.name)
      if (meta.property !== undefined) el.setAttribute('property', meta.property)
      if (meta.httpEquiv !== undefined) el.setAttribute('http-equiv', meta.httpEquiv)
      if (meta.content !== undefined) el.setAttribute('content', meta.content)
      applyTagAttrs(el, meta)
      headEl.appendChild(el)
      createdElements.push(el)
    }

    for (const link of spec.link ?? []) {
      const el = document.createElement('link')
      el.setAttribute('data-part-head', '1')
      if (link.key !== undefined) el.setAttribute('data-part-head-key', link.key)
      if (link.rel !== undefined) el.setAttribute('rel', link.rel)
      if (link.href !== undefined) el.setAttribute('href', link.href)
      if (link.as !== undefined) el.setAttribute('as', link.as)
      if (link.type !== undefined) el.setAttribute('type', link.type)
      if (link.media !== undefined) el.setAttribute('media', link.media)
      if (link.sizes !== undefined) el.setAttribute('sizes', link.sizes)
      if (link.crossOrigin !== undefined) el.setAttribute('crossorigin', link.crossOrigin)
      if (link.integrity !== undefined) el.setAttribute('integrity', link.integrity)
      applyTagAttrs(el, link)
      headEl.appendChild(el)
      createdElements.push(el)
    }

    for (const script of spec.script ?? []) {
      const el = document.createElement('script')
      el.setAttribute('data-part-head', '1')
      if (script.key !== undefined) el.setAttribute('data-part-head-key', script.key)
      if (script.src !== undefined) el.setAttribute('src', script.src)
      if (script.type !== undefined) el.setAttribute('type', script.type)
      if (script.async === true) el.async = true
      if (script.defer === true) el.defer = true
      if (script.noModule === true) el.noModule = true
      if (script.crossOrigin !== undefined) el.setAttribute('crossorigin', script.crossOrigin)
      if (script.integrity !== undefined) el.setAttribute('integrity', script.integrity)
      applyTagAttrs(el, script)
      if (script.text !== undefined) el.textContent = script.text
      headEl.appendChild(el)
      createdElements.push(el)
    }
  }

  return () => {
    for (const el of createdElements) el.remove()
    if (prevTitle !== undefined) document.title = prevTitle
    if (htmlEl !== null) {
      for (const token of addedHtmlClasses) htmlEl.classList.remove(token)
    }
    for (let i = restores.length - 1; i >= 0; i -= 1) {
      const r = restores[i]
      if (r === undefined) continue
      if (r.prev === null) {
        r.el.removeAttribute(r.name)
      } else {
        r.el.setAttribute(r.name, r.prev)
      }
    }
  }
}
