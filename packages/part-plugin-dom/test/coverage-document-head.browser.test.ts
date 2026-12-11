/**
 * Browser tests for `applyDocumentHead` element/attribute mounting and restoration,
 * `formatDocumentTitle` template rules, and `syncDocumentTitle` event and head-mutation triggers.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { applyDocumentHead, formatDocumentTitle, syncDocumentTitle } from '../src/index.ts'

/** Initial document title restored after each test. */
const INITIAL_TITLE = document.title

afterEach(() => {
  document.title = INITIAL_TITLE
})

/** Returns the attribute map of `el` as a plain record. */
function attrsOf(el: Element): Record<string, string> {
  /** Collected attribute name/value pairs. */
  const out: Record<string, string> = {}
  for (const attr of Array.from(el.attributes)) out[attr.name] = attr.value
  return out
}

describe('applyDocumentHead', () => {
  it('sets html and head attributes, then restores the previous values and classes', () => {
    /** Document root element. */
    const html = document.documentElement
    html.setAttribute('data-keep', 'old')
    html.classList.add('preexisting')
    /** Disposer of the mount. */
    const dispose = applyDocumentHead({
      html: {
        dir: 'rtl',
        className: ' preexisting  fresh ',
        attrs: { 'data-keep': 'new', translate: false, inert: true, tabindex: 3 },
        aria: { role: 'application', busy: 'true' }
      },
      head: { data: { version: 2 } }
    })
    expect(html.getAttribute('dir')).toBe('rtl')
    expect(html.getAttribute('data-keep')).toBe('new')
    expect(html.hasAttribute('translate')).toBe(false)
    expect(html.getAttribute('inert')).toBe('')
    expect(html.getAttribute('tabindex')).toBe('3')
    expect(html.getAttribute('role')).toBe('application')
    expect(html.getAttribute('aria-busy')).toBe('true')
    expect(html.classList.contains('fresh')).toBe(true)
    expect(document.head.getAttribute('data-version')).toBe('2')

    dispose()
    expect(html.hasAttribute('dir')).toBe(false)
    expect(html.getAttribute('data-keep')).toBe('old')
    expect(html.hasAttribute('role')).toBe(false)
    expect(html.classList.contains('fresh')).toBe(false)
    expect(html.classList.contains('preexisting')).toBe(true)
    expect(document.head.hasAttribute('data-version')).toBe(false)
    html.removeAttribute('data-keep')
    html.classList.remove('preexisting')
  })

  it('applies object-title attributes to the <title> and applies suffix or %s templates', () => {
    /** Existing `<title>` elements detached for this test. */
    const existing = Array.from(document.head.querySelectorAll('title'))
    for (const el of existing) el.remove()
    try {
      /** Disposer of the object-title mount. */
      const dispose = applyDocumentHead({
        title: { text: 'Orders', attrs: { id: 'page-title' } },
        titleTemplate: ' | Shop'
      })
      expect(document.title).toBe('Orders | Shop')
      /** Mounted title element. */
      const titleEl = document.head.querySelector('title')
      expect(titleEl?.id).toBe('page-title')
      dispose()
      // The page had no <title>; the one the mount needed goes away with it.
      expect(titleEl?.isConnected).toBe(false)
      expect(document.head.querySelector('title')).toBeNull()
      expect(document.title).toBe('')

      /** Disposer of a mount using a template with `%s`. */
      const second = applyDocumentHead({ title: 'Cart', titleTemplate: '%s - Shop' })
      expect(document.title).toBe('Cart - Shop')
      second()
      expect(document.head.querySelector('title')).toBeNull()
    } finally {
      for (const el of Array.from(document.head.querySelectorAll('title'))) el.remove()
      document.head.append(...existing)
    }
  })

  it('mounts meta, link and script tags with every attribute and removes them on dispose', () => {
    /** Disposer of the tag mount. */
    const dispose = applyDocumentHead({
      meta: [
        { key: 'cs', charset: 'utf-8' },
        { name: 'description', content: 'desc' },
        { property: 'og:title', content: 'og', data: { src: 'seo' } },
        { httpEquiv: 'refresh', content: '30' }
      ],
      link: [
        {
          key: 'font',
          rel: 'preload',
          href: '/f.woff2',
          as: 'font',
          type: 'font/woff2',
          media: 'all',
          sizes: 'any',
          crossOrigin: 'anonymous',
          integrity: 'sha384-x'
        }
      ],
      script: [
        {
          key: 'boot',
          type: 'application/json',
          text: '{"a":1}',
          crossOrigin: 'anonymous',
          integrity: 'sha384-y',
          aria: { hidden: true }
        },
        { src: 'data:text/javascript,', async: true, defer: true, noModule: true }
      ]
    })
    /** Mounted head elements tagged by the manager. */
    const mounted = Array.from(document.head.querySelectorAll('[data-part-head]'))
    expect(mounted.map((el) => el.tagName)).toEqual([
      'META',
      'META',
      'META',
      'META',
      'LINK',
      'SCRIPT',
      'SCRIPT'
    ])
    expect(attrsOf(mounted[0] as Element)).toMatchObject({
      'data-part-head-key': 'cs',
      charset: 'utf-8'
    })
    expect(attrsOf(mounted[2] as Element)).toMatchObject({
      property: 'og:title',
      'data-src': 'seo'
    })
    expect(attrsOf(mounted[3] as Element)).toMatchObject({ 'http-equiv': 'refresh' })
    expect(attrsOf(mounted[4] as Element)).toEqual({
      'data-part-head': '1',
      'data-part-head-key': 'font',
      rel: 'preload',
      href: '/f.woff2',
      as: 'font',
      type: 'font/woff2',
      media: 'all',
      sizes: 'any',
      crossorigin: 'anonymous',
      integrity: 'sha384-x'
    })
    /** JSON data script. */
    const dataScript = mounted[5] as HTMLScriptElement
    expect(dataScript.textContent).toBe('{"a":1}')
    expect(attrsOf(dataScript)).toMatchObject({ 'aria-hidden': '', crossorigin: 'anonymous' })
    /** External script with loading flags. */
    const external = mounted[6] as HTMLScriptElement
    expect([external.async, external.defer, external.noModule]).toEqual([true, true, true])

    dispose()
    expect(document.head.querySelectorAll('[data-part-head]')).toHaveLength(0)
  })
})

describe('applyDocumentHead title owners', () => {
  it('keeps $ sequences of the title text in a %s template', () => {
    const dispose = applyDocumentHead({ title: 'Price $$ and $&', titleTemplate: '%s | Shop' })
    expect(document.title).toBe('Price $$ and $& | Shop')
    dispose()
  })

  it('keeps the newest title when an older mount unmounts first, and restores the original last', () => {
    document.title = 'Original'
    // A route change mounts the next page before the previous one unmounts.
    const disposeA = applyDocumentHead({ title: 'Page A' })
    const disposeB = applyDocumentHead({ title: 'Page B' })
    disposeA()
    expect(document.title).toBe('Page B')
    expect(document.head.querySelectorAll('title')).toHaveLength(1)
    disposeB()
    expect(document.title).toBe('Original')
  })

  it('shows the previous mount again when the newest unmounts first', () => {
    document.title = 'Original'
    const disposeA = applyDocumentHead({ title: 'Page A' })
    const disposeB = applyDocumentHead({ title: 'Page B' })
    disposeB()
    expect(document.title).toBe('Page A')
    disposeA()
    expect(document.title).toBe('Original')
  })
})

describe('formatDocumentTitle', () => {
  it('handles empty brands, %s templates, empty subjects and custom separators', () => {
    expect(formatDocumentTitle(' Orders ')).toBe('Orders')
    expect(formatDocumentTitle('Orders', '  ')).toBe('Orders')
    expect(formatDocumentTitle('Orders', '%s | Shop')).toBe('Orders | Shop')
    expect(formatDocumentTitle('', '%s | Shop')).toBe('| Shop')
    expect(formatDocumentTitle('', 'Shop')).toBe('Shop')
    expect(formatDocumentTitle('Orders', 'Shop', ' - ')).toBe('Orders - Shop')
    // `$` sequences in the subject are text, not replacement patterns.
    expect(formatDocumentTitle('Save $& Exit $$', '%s | Shop')).toBe('Save $& Exit $$ | Shop')
  })
})

describe('syncDocumentTitle', () => {
  it('re-applies on custom events and head mutations, skips popstate when disabled, and disposes', async () => {
    /** Title the resolver returns. */
    let wanted = 'First'
    /** Disposer of the title sync. */
    const stop = syncDocumentTitle({
      resolve: () => wanted,
      events: ['app:route'],
      watchNavigation: false,
      watchHead: true
    })
    expect(document.title).toBe('First')

    wanted = 'Second'
    window.dispatchEvent(new Event('popstate'))
    expect(document.title).toBe('First')
    window.dispatchEvent(new Event('app:route'))
    expect(document.title).toBe('Second')

    document.title = 'Overwritten'
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    expect(document.title).toBe('Second')

    stop()
    stop()
    wanted = 'Third'
    window.dispatchEvent(new Event('app:route'))
    expect(document.title).toBe('Second')
  })
})
