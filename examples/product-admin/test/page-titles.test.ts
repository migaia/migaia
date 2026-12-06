/**
 * Page titles of the product admin example follow the chosen language: every page that declares a
 * title names a message, and that message exists in en and in zh. The editor's page switch and the
 * console's project map show these titles, so a literal title stays English on a zh screen.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { adminMessages } from '../messages/admin.ts'

/** Pages folder of the product admin example. */
const PAGES_DIR = resolve(import.meta.dirname, '..', 'pages')

/** CJK ideograph matcher for zh titles. */
const HAN = /[一-鿿]/

describe('product admin page titles', () => {
  it('name an admin message that exists in en and zh', () => {
    /** Pages whose title is not a translated admin message, as `file: reason` lines. */
    const untranslated: string[] = []
    /** Number of pages that declare a title. */
    let titled = 0
    for (const file of readdirSync(PAGES_DIR)) {
      /** Title the page declares, when it has one. */
      const title = (
        JSON.parse(readFileSync(resolve(PAGES_DIR, file), 'utf8')) as { title?: unknown }
      ).title
      if (title === undefined) continue
      titled += 1
      /** Message reference of the title, when it is one. */
      const ref = typeof title === 'object' && title !== null ? (title as { $t?: unknown }).$t : ''
      if (typeof ref !== 'string' || !ref.startsWith('admin:')) {
        untranslated.push(`${file}: ${JSON.stringify(title)}`)
        continue
      }
      /** Key of the message inside the admin catalogs. */
      const key = ref.slice('admin:'.length)
      /** En and zh texts of the message. */
      const en = (adminMessages.en as Record<string, string>)[key]
      const zh = (adminMessages.zh as Record<string, string>)[key]
      if (typeof en !== 'string' || typeof zh !== 'string' || !HAN.test(zh)) {
        untranslated.push(`${file}: ${ref} en=${String(en)} zh=${String(zh)}`)
      }
    }
    expect(titled).toBeGreaterThanOrEqual(8)
    expect(untranslated).toEqual([])
  })
})
