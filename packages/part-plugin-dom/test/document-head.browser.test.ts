import { afterEach, describe, expect, it } from 'vitest'
import { applyDocumentHead } from '../src/index.ts'

/** Active disposers accumulated during a test case. */
const disposers: Array<() => void> = []

afterEach(() => {
  while (disposers.length > 0) {
    /** Disposer function being invoked during cleanup. */
    const dispose = disposers.pop()
    if (dispose !== undefined) dispose()
  }
})

describe('applyDocumentHead', () => {
  it('applies html, head, title with titleTemplate, meta, link, and script, then restores on unmount', () => {
    /** Baseline title before applying metadata. */
    const initialTitle = 'Initial Title'
    document.title = initialTitle
    document.documentElement.setAttribute('lang', 'en')
    document.documentElement.classList.add('existing-cls')

    /** Disposer returned by `applyDocumentHead`. */
    const dispose = applyDocumentHead({
      html: {
        lang: 'zh-CN',
        dir: 'ltr',
        className: 'tianshu-auth existing-cls',
        attrs: { 'x-theme': 'dark' },
        data: { mode: 'orbital' },
        aria: { role: 'document', busy: false }
      },
      head: {
        data: { shell: 'console' }
      },
      title: {
        text: '登录',
        data: { page: 'login' },
        aria: { live: 'polite' }
      },
      titleTemplate: '%s(天枢)',
      meta: [
        {
          key: 'desc',
          name: 'description',
          content: '天枢控制台登录',
          data: { source: 'metadata' }
        }
      ],
      link: [
        {
          key: 'canonical',
          rel: 'canonical',
          href: 'https://tianshu.example/login',
          attrs: { hreflang: 'zh-CN' }
        }
      ],
      script: [
        {
          key: 'boot',
          type: 'application/json',
          text: '{"ok":true}',
          data: { boot: '1' }
        }
      ]
    })
    disposers.push(dispose)

    expect(document.documentElement.getAttribute('lang')).toBe('zh-CN')
    expect(document.documentElement.getAttribute('dir')).toBe('ltr')
    expect(document.documentElement.classList.contains('tianshu-auth')).toBe(true)
    expect(document.documentElement.classList.contains('existing-cls')).toBe(true)
    expect(document.documentElement.getAttribute('x-theme')).toBe('dark')
    expect(document.documentElement.getAttribute('data-mode')).toBe('orbital')
    expect(document.documentElement.getAttribute('role')).toBe('document')
    expect(document.documentElement.hasAttribute('aria-busy')).toBe(false)
    expect(document.head.getAttribute('data-shell')).toBe('console')
    expect(document.title).toBe('登录(天枢)')

    /** Mounted `<meta>` element with key `desc`. */
    const metaEl = document.head.querySelector('meta[data-part-head-key="desc"]')
    expect(metaEl?.getAttribute('name')).toBe('description')
    expect(metaEl?.getAttribute('content')).toBe('天枢控制台登录')
    expect(metaEl?.getAttribute('data-source')).toBe('metadata')

    /** Mounted `<link>` element with key `canonical`. */
    const linkEl = document.head.querySelector('link[data-part-head-key="canonical"]')
    expect(linkEl?.getAttribute('rel')).toBe('canonical')
    expect(linkEl?.getAttribute('href')).toBe('https://tianshu.example/login')
    expect(linkEl?.getAttribute('hreflang')).toBe('zh-CN')

    /** Mounted `<script>` element with key `boot`. */
    const scriptEl = document.head.querySelector('script[data-part-head-key="boot"]')
    expect(scriptEl?.getAttribute('type')).toBe('application/json')
    expect(scriptEl?.textContent).toBe('{"ok":true}')
    expect(scriptEl?.getAttribute('data-boot')).toBe('1')

    dispose()
    disposers.pop()

    expect(document.title).toBe(initialTitle)
    expect(document.documentElement.getAttribute('lang')).toBe('en')
    expect(document.documentElement.hasAttribute('dir')).toBe(false)
    expect(document.documentElement.classList.contains('tianshu-auth')).toBe(false)
    expect(document.documentElement.classList.contains('existing-cls')).toBe(true)
    expect(document.documentElement.hasAttribute('x-theme')).toBe(false)
    expect(document.documentElement.hasAttribute('data-mode')).toBe(false)
    expect(document.documentElement.hasAttribute('role')).toBe(false)
    expect(document.head.hasAttribute('data-shell')).toBe(false)
    expect(document.head.querySelector('[data-part-head="1"]')).toBeNull()
  })

  it('appends titleTemplate as a suffix when %s placeholder is omitted', () => {
    document.title = 'Before'
    /** Disposer for suffix-template test. */
    const dispose = applyDocumentHead({
      title: '租户',
      titleTemplate: ' · 天枢'
    })
    disposers.push(dispose)
    expect(document.title).toBe('租户 · 天枢')
  })
})
