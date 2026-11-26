import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import type { IPageNode, IUnit } from '@migaia/part-host'
import type { INodeEmitState, IPageEmitCtx } from '@migaia/part-host/emit'
import {
  DomErrorCode,
  ERROR_SOURCE,
  ThemeRuntime,
  styleLayerEmitter,
  useTheme,
  validateNodeStyleHooks
} from '../src/index.ts'
import { mountReact, type IMountedTestRoot } from './helpers/react-mount.ts'

/** Active mounted React roots cleaned up after each test. */
const mountedRoots: IMountedTestRoot[] = []

/** Custom style element ids created during tests and cleaned up afterwards. */
const createdStyleIds: string[] = []

afterEach(async () => {
  while (mountedRoots.length > 0) {
    /** Most recently mounted React root handle. */
    const root = mountedRoots.pop()
    if (root !== undefined) await root.unmount()
  }
  while (createdStyleIds.length > 0) {
    /** Managed `<style>` identifier to remove from `document.head`. */
    const styleId = createdStyleIds.pop()
    if (styleId !== undefined) {
      document.querySelector(`style[data-partom-theme-id="${styleId}"]`)?.remove()
    }
  }
  delete document.documentElement.dataset.theme
})

/** Props accepted by `ThemeObserverView`. */
type IThemeObserverViewProps = {
  readonly runtime: ThemeRuntime
}

/** Reactive theme display component subscribing through `useTheme`. */
function ThemeObserverView(props: IThemeObserverViewProps) {
  /** Currently active theme name from `props.runtime`. */
  const activeTheme = useTheme(props.runtime)
  return <div data-testid="active-theme">{activeTheme}</div>
}

/** Builds a minimal `IUnit` stub declaring typed `styleHooks`. */
function createStyledPartUnit(): IUnit {
  return {
    kind: 'part',
    id: 'card',
    localId: 'card',
    origin: 'project',
    file: '/tmp/parts/card/index.tsx',
    path: 'parts/card/index.tsx',
    config: {
      kind: 'part',
      component: 'Card',
      props: {},
      events: [],
      styleHooks: {
        surface: 'color',
        radius: 'length',
        accent: 'token',
        weight: 'number',
        fontFamily: 'string'
      }
    },
    exports: new Set(['Card']),
    runtimeImports: []
  }
}

describe('style hook validation, reactive theme switching, and single stylesheet injection', () => {
  it('rejects mismatched style hook value types at generation time and maps valid hooks to CSS variables', () => {
    /** Part unit declaring all five style hook types. */
    const part = createStyledPartUnit()

    /** Valid style hook values pass and resolve to `--<hook>` custom properties. */
    const validNode: IPageNode = {
      id: 'hero-card',
      part: 'card',
      style: {
        surface: '#0f172a',
        radius: '12px',
        accent: 'var(--brand-accent)',
        weight: 600,
        fontFamily: 'Inter, sans-serif'
      }
    }
    expect(
      validateNodeStyleHooks(
        validNode,
        part.config.kind === 'part' ? part.config.styleHooks : undefined
      )
    ).toEqual({
      '--surface': '#0f172a',
      '--radius': '12px',
      '--accent': 'var(--brand-accent)',
      '--weight': 600,
      '--fontFamily': 'Inter, sans-serif'
    })

    /** Invalid style hook cases covering each declared hook type. */
    const invalidCases: readonly Readonly<Record<string, string | number>>[] = [
      { surface: 'not-a-color' },
      { radius: '16zz' },
      { accent: '#ffffff' },
      { weight: 'heavy' },
      { fontFamily: 'Inter; background: red' }
    ]

    for (const style of invalidCases) {
      /** Captured generation-time validation error. */
      let caught: unknown
      try {
        styleLayerEmitter.emit?.(
          {} as IPageEmitCtx,
          {} as INodeEmitState,
          { id: 'bad-card', part: 'card', style },
          part
        )
      } catch (error) {
        caught = error
      }
      expect(caught).toBeInstanceOf(Error)
      expect((caught as { readonly source?: string; readonly code?: string }).source).toBe(
        ERROR_SOURCE
      )
      expect((caught as { readonly source?: string; readonly code?: string }).code).toBe(
        DomErrorCode.STYLE_HOOK_TYPE_INVALID
      )
    }
  })

  it('updates computed CSS custom properties on theme switch and injects one stylesheet only once', async () => {
    /** Unique managed style tag id for this test. */
    const styleId = 'test-style-theme-once'
    createdStyleIds.push(styleId)

    /** Isolated theme runtime managing light and dark CSS variables. */
    const runtime = new ThemeRuntime('light', styleId)
    runtime.registerThemes({
      light: {
        surface: 'rgb(255, 255, 255)',
        ink: 'rgb(15, 23, 42)'
      },
      dark: {
        surface: 'rgb(15, 23, 42)',
        ink: 'rgb(248, 250, 252)'
      }
    })

    /** Mounted React observer subscribed via `useTheme`. */
    const mounted = await mountReact(<ThemeObserverView runtime={runtime} />)
    mountedRoots.push(mounted)

    await act(async () => {
      runtime.setTheme('light')
    })

    /** First injected `<style>` element in `document.head`. */
    const lightStyles = document.querySelectorAll<HTMLStyleElement>(
      `style[data-partom-theme-id="${styleId}"]`
    )
    expect(lightStyles).toHaveLength(1)
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(getComputedStyle(document.documentElement).getPropertyValue('--surface').trim()).toBe(
      'rgb(255, 255, 255)'
    )
    expect(mounted.container.querySelector('[data-testid="active-theme"]')?.textContent).toBe(
      'light'
    )

    /** Switching themes updates CSS custom properties and reuses the exact same `<style>` tag. */
    await act(async () => {
      runtime.setTheme('dark')
    })
    /** Stylesheet list after switching to dark theme. */
    const darkStyles = document.querySelectorAll<HTMLStyleElement>(
      `style[data-partom-theme-id="${styleId}"]`
    )
    expect(darkStyles).toHaveLength(1)
    expect(darkStyles[0]).toBe(lightStyles[0])
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(getComputedStyle(document.documentElement).getPropertyValue('--surface').trim()).toBe(
      'rgb(15, 23, 42)'
    )
    expect(getComputedStyle(document.documentElement).getPropertyValue('--ink').trim()).toBe(
      'rgb(248, 250, 252)'
    )
    expect(mounted.container.querySelector('[data-testid="active-theme"]')?.textContent).toBe(
      'dark'
    )

    /** Repeated calls to `ensureStylesheet` and `setTheme` never create a second stylesheet. */
    runtime.ensureStylesheet(':root[data-theme="dark"] { --surface: rgb(15, 23, 42); }')
    await act(async () => {
      runtime.setTheme('light')
      runtime.setTheme('dark')
    })
    expect(document.querySelectorAll(`style[data-partom-theme-id="${styleId}"]`)).toHaveLength(1)
  })
})
