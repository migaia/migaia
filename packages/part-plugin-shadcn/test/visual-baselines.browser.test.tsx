/**
 * Styled Chromium visual-baseline acceptance test for `@migaia/part-plugin-shadcn`: Renders
 * representative shadcn parts (Button variants, Input/Label, Switch, Badge, Card, Table, Tabs,
 * Alert) styled with Tailwind v4 + `@migaia/part-plugin-shadcn/theme.css` in both dark and light
 * themes and compares them against committed `toMatchScreenshot` baselines.
 */
import '../src/theme.css'
import { act, createElement, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { page } from 'vitest/browser'
import { Alert, AlertDescription, AlertTitle } from '../src/ui/alert.tsx'
import { Badge } from '../src/ui/badge.tsx'
import { Button } from '../src/ui/button.tsx'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle
} from '../src/ui/card.tsx'
import { Input } from '../src/ui/input.tsx'
import { Label } from '../src/ui/label.tsx'
import { Switch } from '../src/ui/switch.tsx'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../src/ui/table.tsx'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../src/ui/tabs.tsx'

/** Mounted Chromium root cleaned up after each test case. */
type IBaselineMount = {
  readonly container: HTMLDivElement
  readonly root: Root
}

/** Active mounts disposed in `afterEach`. */
const mounts: IBaselineMount[] = []

/** Renders a representative styled shadcn gallery inside `theme` (`dark` or `light`). */
function renderShadcnGallery(theme: 'dark' | 'light'): ReactElement {
  return createElement(
    'section',
    {
      'data-testid': `shadcn-gallery-${theme}`,
      'data-theme': theme,
      className: `${theme === 'dark' ? 'dark ' : ''}bg-background text-foreground p-6 grid gap-5 w-[880px]`
    },
    createElement(
      'div',
      { className: 'flex items-center justify-between border-b border-border pb-3' },
      createElement(
        'h1',
        { className: 'text-lg font-semibold tracking-tight' },
        'Project workspace'
      ),
      createElement(
        'div',
        { className: 'flex items-center gap-2' },
        createElement(Badge, null, 'Active'),
        createElement(Badge, { variant: 'secondary' }, 'v2.4.0'),
        createElement(Badge, { variant: 'outline' }, 'prod'),
        createElement(Badge, { variant: 'destructive' }, 'Alert')
      )
    ),
    createElement(
      'div',
      { className: 'flex flex-wrap items-center gap-2' },
      createElement(Button, null, 'Deploy release'),
      createElement(Button, { variant: 'secondary' }, 'Preview'),
      createElement(Button, { variant: 'outline' }, 'Configure'),
      createElement(Button, { variant: 'ghost' }, 'History'),
      createElement(Button, { variant: 'destructive' }, 'Rollback')
    ),
    createElement(
      'div',
      { className: 'grid grid-cols-2 gap-4' },
      createElement(
        Card,
        null,
        createElement(
          CardHeader,
          null,
          createElement(CardTitle, null, 'Environment settings'),
          createElement(CardDescription, null, 'Configure workspace release target and options.')
        ),
        createElement(
          CardContent,
          { className: 'grid gap-3' },
          createElement(
            'div',
            { className: 'grid gap-1.5' },
            createElement(Label, { htmlFor: `slug-${theme}` }, 'Workspace slug'),
            createElement(Input, {
              id: `slug-${theme}`,
              defaultValue: 'commerce-prod',
              readOnly: true
            })
          ),
          createElement(
            'div',
            { className: 'flex items-center justify-between pt-1' },
            createElement(Label, { htmlFor: `pub-${theme}` }, 'Public artifact read'),
            createElement(Switch, { id: `pub-${theme}`, defaultChecked: true })
          )
        ),
        createElement(
          CardFooter,
          { className: 'justify-end gap-2' },
          createElement(Button, { variant: 'outline', size: 'sm' }, 'Reset'),
          createElement(Button, { size: 'sm' }, 'Apply')
        )
      ),
      createElement(
        'div',
        { className: 'grid gap-4' },
        createElement(
          Tabs,
          { defaultValue: 'builds' },
          createElement(
            TabsList,
            null,
            createElement(TabsTrigger, { value: 'builds' }, 'Builds'),
            createElement(TabsTrigger, { value: 'envs' }, 'Environments')
          ),
          createElement(
            TabsContent,
            { value: 'builds', className: 'pt-2' },
            createElement(
              Table,
              null,
              createElement(
                TableHeader,
                null,
                createElement(
                  TableRow,
                  null,
                  createElement(TableHead, null, 'Build'),
                  createElement(TableHead, null, 'Hash'),
                  createElement(TableHead, { className: 'text-right' }, 'Size')
                )
              ),
              createElement(
                TableBody,
                null,
                createElement(
                  TableRow,
                  null,
                  createElement(TableCell, { className: 't-tabular font-medium' }, '#104'),
                  createElement(TableCell, { className: 't-mono text-xs' }, '41d0a8f0'),
                  createElement(TableCell, { className: 't-tabular text-right' }, '42.8 KB')
                ),
                createElement(
                  TableRow,
                  null,
                  createElement(TableCell, { className: 't-tabular font-medium' }, '#103'),
                  createElement(TableCell, { className: 't-mono text-xs' }, '9c7e2b14'),
                  createElement(TableCell, { className: 't-tabular text-right' }, '41.9 KB')
                )
              )
            )
          )
        ),
        createElement(
          Alert,
          null,
          createElement(AlertTitle, null, 'Build verified'),
          createElement(AlertDescription, null, 'Artifact checksum matched and ready to promote.')
        )
      )
    )
  )
}

/** Mounts a themed gallery with deterministic font/animation rules for screenshot stability. */
function mountGallery(theme: 'dark' | 'light'): IBaselineMount {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  document.documentElement.dataset.theme = theme
  document.documentElement.classList.toggle('dark', theme === 'dark')
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  act(() => {
    root.render(renderShadcnGallery(theme))
  })
  const record: IBaselineMount = { container, root }
  mounts.push(record)
  return record
}

/** Unmounts and removes a test gallery cleanly. */
function cleanupGallery(mount: IBaselineMount): void {
  act(() => {
    mount.root.unmount()
  })
  mount.container.remove()
}

afterEach(() => {
  delete document.documentElement.dataset.theme
  document.documentElement.classList.remove('dark')
  while (mounts.length > 0) {
    const m = mounts.pop()
    if (m !== undefined) cleanupGallery(m)
  }
})

describe('Styled shadcn component visual baselines in Chromium', () => {
  it('matches the dark theme visual baseline', async () => {
    mountGallery('dark')
    await expect(page.getByTestId('shadcn-gallery-dark')).toMatchScreenshot('shadcn-gallery-dark', {
      screenshotOptions: { animations: 'disabled' }
    })
  })

  it('matches the light theme visual baseline', async () => {
    mountGallery('light')
    await expect(page.getByTestId('shadcn-gallery-light')).toMatchScreenshot(
      'shadcn-gallery-light',
      { screenshotOptions: { animations: 'disabled' } }
    )
  })
})
