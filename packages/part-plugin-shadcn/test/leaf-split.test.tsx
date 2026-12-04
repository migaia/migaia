/**
 * Shadcn parts that used to switch optional headers and labels on a prop are now single leaves, and
 * the optional pieces are separate parts that metadata composes. A card is `shadcn:card` around
 * `shadcn:card-header`, `shadcn:card-title`, `shadcn:card-description` and `shadcn:card-content`;
 * an alert is `shadcn:alert` around `shadcn:alert-title` and `shadcn:alert-description`. A progress
 * bar, spinner or slider takes its `label` as the accessible name only; metadata places any visible
 * caption beside it.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { checkEscapeLeaves, scanProject, type IFinding, type IProject } from '@migaia/part-host'
import { ShadcnAlertDescription } from '../src/parts/alert-description/index.tsx'
import { ShadcnAlertTitle } from '../src/parts/alert-title/index.tsx'
import { ShadcnAlert } from '../src/parts/alert/index.tsx'
import { ShadcnAvatar } from '../src/parts/avatar/index.tsx'
import { ShadcnCardContent } from '../src/parts/card-content/index.tsx'
import { ShadcnCardDescription } from '../src/parts/card-description/index.tsx'
import { ShadcnCardHeader } from '../src/parts/card-header/index.tsx'
import { ShadcnCardTitle } from '../src/parts/card-title/index.tsx'
import { ShadcnCard } from '../src/parts/card/index.tsx'
import { ShadcnEmpty } from '../src/parts/empty/index.tsx'
import { ShadcnLabel } from '../src/parts/label/index.tsx'
import { ShadcnProgress } from '../src/parts/progress/index.tsx'
import { ShadcnSlider } from '../src/parts/slider/index.tsx'
import { ShadcnSpinner } from '../src/parts/spinner/index.tsx'

/** Parts of this split; each must exist and be a clean escape leaf. */
const SPLIT_PARTS = [
  'shadcn:card',
  'shadcn:card-header',
  'shadcn:card-title',
  'shadcn:card-description',
  'shadcn:card-content',
  'shadcn:alert',
  'shadcn:alert-title',
  'shadcn:alert-description',
  'shadcn:empty',
  'shadcn:label',
  'shadcn:progress',
  'shadcn:spinner',
  'shadcn:slider',
  'shadcn:avatar'
] as const

/** Temporary project that enables only the shadcn plugin. */
let root = ''

/** Scanned project. */
let project: IProject

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'leaf-split-'))
  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'split' }))
  writeFileSync(
    join(root, 'part.config.ts'),
    `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['shadcn'] })\n`
  )
  project = await scanProject(root)
})

afterAll(() => {
  if (root !== '') rmSync(root, { recursive: true, force: true })
})

describe('split shadcn leaves', () => {
  it('exist and report no escape-leaf finding', () => {
    /** Findings of every plugin part. */
    const findings: IFinding[] = []
    checkEscapeLeaves(project, findings)
    /** Part ids the project declares. */
    const declared = new Set([...project.units.values()].map((unit) => unit.id))
    expect(SPLIT_PARTS.filter((id) => !declared.has(id))).toEqual([])
    expect(
      findings
        .filter((finding) => SPLIT_PARTS.some((id) => finding.address === `part:${id}`))
        .map((finding) => finding.message)
    ).toEqual([])
  })

  it('composes a card from its header, title, description and content parts', () => {
    /** Card markup. */
    const html = renderToStaticMarkup(
      h(
        ShadcnCard,
        { testId: 'c' },
        h(
          ShadcnCardHeader,
          null,
          h(ShadcnCardTitle, { text: 'Orders' }),
          h(ShadcnCardDescription, { text: 'Last 7 days' })
        ),
        h(ShadcnCardContent, { className: 'pt-2' }, 'body')
      )
    )
    expect(html).toMatch(/data-slot="card-title"[^>]*>Orders</)
    expect(html).toMatch(/data-slot="card-description"[^>]*>Last 7 days</)
    expect(html).toMatch(/data-slot="card-content" class="[^"]*pt-2[^"]*">body</)
  })

  it('renders a card without a header when metadata composes none', () => {
    /** Card markup. */
    const html = renderToStaticMarkup(h(ShadcnCard, null, 'only'))
    expect(html).not.toContain('card-header')
    expect(html).toContain('only')
  })

  it('composes an alert from its title and description parts', () => {
    /** Alert markup. */
    const html = renderToStaticMarkup(
      h(
        ShadcnAlert,
        { variant: 'destructive' },
        h(ShadcnAlertTitle, { text: 'Failed' }),
        h(ShadcnAlertDescription, { text: 'Try again' })
      )
    )
    expect(html).toMatch(/data-slot="alert-title"[^>]*>Failed</)
    expect(html).toMatch(/data-slot="alert-description"[^>]*>Try again</)
  })

  it('renders an empty state as its icon and the composed children', () => {
    /** Empty-state markup. */
    const html = renderToStaticMarkup(h(ShadcnEmpty, { testId: 'e' }, 'Nothing yet'))
    expect(html).toContain('<svg')
    expect(html).toContain('Nothing yet')
  })

  it('renders a label as its text and composed children', () => {
    /** Label markup. */
    const html = renderToStaticMarkup(h(ShadcnLabel, { text: 'Code' }, h('span', null, '*')))
    expect(html).toMatch(/>Code<span>\*<\/span><\/label>/)
  })

  it('names a progress bar, spinner and slider by label without visible text', () => {
    /** Progress markup. */
    const progress = renderToStaticMarkup(h(ShadcnProgress, { value: 40, label: 'Upload' }))
    /** Spinner markup. */
    const spinner = renderToStaticMarkup(h(ShadcnSpinner, { label: 'Saving' }))
    /** Slider markup. */
    const slider = renderToStaticMarkup(h(ShadcnSlider, { value: 2, label: 'Speed' }))
    expect(progress).toMatch(
      /role="progressbar"[^>]*aria-label="Upload"|aria-label="Upload"[^>]*role="progressbar"/
    )
    expect(progress).not.toContain('>Upload<')
    expect(spinner).toMatch(/role="status"[^>]*aria-label="Saving"/)
    expect(spinner).not.toContain('>Saving<')
    expect(slider).not.toContain('>Speed<')
  })

  it('always mounts the avatar image so the fallback covers a missing source', () => {
    /** Avatar markup without a source. */
    const html = renderToStaticMarkup(h(ShadcnAvatar, { fallback: 'AL' }))
    expect(html).toContain('AL')
  })
})
