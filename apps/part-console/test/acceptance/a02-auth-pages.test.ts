/**
 * Acceptance A02 — the four auth pages in the user-approved full-screen design (2026-12-01): the
 * orbital art fills the viewport and the form card is centred over it. Checked in zh/en ×
 * dark/light × 1440/390. Reviewer-owned; do not edit.
 */
import type { Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  BANNED_TEXT,
  HAN,
  horizontalOverflow,
  Locale,
  missingArbitraryClasses,
  openContext,
  shot,
  startStack,
  Theme,
  watchProblems,
  ZH_BANNED_ENGLISH,
  type IStack
} from './harness.ts'

/** Stack shared by the whole file. */
let stack: IStack

beforeAll(async () => {
  stack = await startStack()
}, 120_000)

afterAll(async () => {
  await stack?.stop()
})

/** Auth routes under test; the invite token is deliberately unknown (the page must still render). */
const AUTH_ROUTES = {
  login: '/login',
  signup: '/signup',
  forgot: '/forgot-reset',
  invite: '/invite/unknown-token'
} as const

/** Viewport sizes under test. */
const SIZES = [
  { name: '1440', width: 1440, height: 900 },
  { name: '390', width: 390, height: 844 }
] as const

/** Measures the form card (first ancestor of the first input that paints a surface) and the art. */
async function measure(page: Page): Promise<{ card: DOMRect | null; artCoverage: number }> {
  return page.evaluate(() => {
    const input = document.querySelector('input')
    let el: HTMLElement | null = input?.parentElement ?? null
    while (el && el !== document.body) {
      const cs = getComputedStyle(el)
      const painted =
        !/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor) ||
        parseFloat(cs.borderTopWidth) > 0
      if (painted && el.getBoundingClientRect().width > 200) break
      el = el.parentElement
    }
    const card = el && el !== document.body ? el.getBoundingClientRect().toJSON() : null
    let best = 0
    for (const c of Array.from(document.querySelectorAll('canvas'))) {
      const r = c.getBoundingClientRect()
      best = Math.max(best, Math.min(r.width / innerWidth, r.height / innerHeight))
    }
    return { card, artCoverage: best }
  })
}

describe('A02 auth pages', () => {
  for (const locale of Object.values(Locale)) {
    for (const theme of Object.values(Theme)) {
      for (const size of SIZES) {
        it(`renders every auth page centred and complete (${locale} ${theme} ${size.name})`, async () => {
          const context = await openContext(stack, {
            locale,
            theme,
            width: size.width,
            height: size.height
          })
          const page = await context.newPage()
          const problems = watchProblems(page)
          const failures: string[] = []
          for (const [name, route] of Object.entries(AUTH_ROUTES)) {
            await page.goto(`${stack.consoleUrl}${route}`, { waitUntil: 'networkidle' })
            await page.waitForTimeout(800)
            await shot(page, `a02-${name}-${locale}-${theme}-${size.name}`)
            const { card, artCoverage } = await measure(page)
            const text = await page.evaluate(() => document.body.innerText)
            if (card === null) failures.push(`${name}: no form card`)
            else {
              if (
                card.left < 0 ||
                card.right > size.width ||
                card.top < 0 ||
                card.bottom > size.height
              )
                failures.push(`${name}: card outside viewport ${JSON.stringify(card)}`)
              const centreGap = Math.abs(card.left + card.width / 2 - size.width / 2)
              if (centreGap > 2)
                failures.push(`${name}: card off-centre by ${centreGap.toFixed(1)}px`)
            }
            if (size.name === '1440' && artCoverage < 0.95)
              failures.push(
                `${name}: art covers ${artCoverage.toFixed(2)} of viewport, not full-screen`
              )
            const overflow = await horizontalOverflow(page)
            if (overflow > 0) failures.push(`${name}: horizontal overflow ${overflow}px`)
            const missing = await missingArbitraryClasses(page)
            if (missing.length > 0)
              failures.push(`${name}: classes without CSS ${missing.join(' ')}`)
            if (BANNED_TEXT.test(text))
              failures.push(`${name}: banned text ${text.match(BANNED_TEXT)?.[0]}`)
            if (!/天枢|Tianshu/.test(text)) failures.push(`${name}: brand missing`)
            if (locale === 'en' && HAN.test(text))
              failures.push(`${name}: Han text in en: ${text.match(/\p{Script=Han}+/u)?.[0]}`)
            if (locale === 'zh' && ZH_BANNED_ENGLISH.test(text))
              failures.push(`${name}: English in zh: ${text.match(ZH_BANNED_ENGLISH)?.[0]}`)
          }
          await context.close()
          expect(failures).toEqual([])
          expect(problems.pageErrors).toEqual([])
          // The unknown invite token is expected to 404; the browser logs that as a resource error.
          expect(
            problems.consoleErrors.filter((e) => !e.includes('Failed to load resource'))
          ).toEqual([])
        }, 120_000)
      }
    }
  }
})
