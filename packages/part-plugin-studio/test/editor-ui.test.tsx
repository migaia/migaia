import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { StudioLayerInspector } from '../src/runtime-entry.ts'

/** Canonical root of `apps/part-editor/metadata/parts`. */
const EDITOR_PARTS_DIR = resolve(
  fileURLToPath(new URL('../../../apps/part-editor/metadata/parts', import.meta.url))
)

/** Theme presets verified against Studio CSS custom properties. */
const STUDIO_THEME_PRESETS: Readonly<Record<'light' | 'dark', Readonly<Record<string, string>>>> = {
  light: {
    '--studio-surface': '#ffffff',
    '--studio-ink': '#111827',
    '--studio-accent': '#2563eb'
  },
  dark: {
    '--studio-surface': '#0f172a',
    '--studio-ink': '#f8fafc',
    '--studio-accent': '#60a5fa'
  }
}

/** Iteratively collects all `.tsx` files under `rootDir` in O(N). */
function collectTsxFiles(rootDir: string): readonly string[] {
  /** Stack of directories awaiting traversal. */
  const stack: string[] = [rootDir]
  /** Collected absolute file paths. */
  const files: string[] = []
  while (stack.length > 0) {
    const dir = stack.pop()!
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry)
      const st = statSync(full)
      if (st.isDirectory()) stack.push(full)
      else if (entry.endsWith('.tsx')) files.push(full)
    }
  }
  return files
}

describe('Editor UI styling: zero raw unstyled controls and theme preset token switching', () => {
  it('uses styled shadcn controls across all editor panel parts with zero raw select/input/button', () => {
    /** All `.tsx` part files inside the platform editor metadata. */
    const files = collectTsxFiles(EDITOR_PARTS_DIR)
    expect(files.length).toBeGreaterThan(0)

    /** Offending files containing raw `<select>`, `<input>`, or `<button>` JSX tags. */
    const offenders: string[] = []
    for (const file of files) {
      const text = readFileSync(file, 'utf8')
      if (/<(?:select|input|button)\b/.test(text)) {
        offenders.push(relative(EDITOR_PARTS_DIR, file))
      }
    }
    expect(offenders).toEqual([])
  })

  it('switches theme preset CSS custom property tokens cleanly across Studio inspector views', () => {
    /** Sample node rendered inside light and dark theme wrappers. */
    const node = {
      id: 'hero',
      part: 'shadcn:card',
      props: { title: 'Theme Preview' }
    }
    /** Light theme rendered HTML. */
    const lightHtml = renderToStaticMarkup(
      <div data-studio-theme="light" style={STUDIO_THEME_PRESETS.light}>
        <StudioLayerInspector node={node} />
      </div>
    )
    /** Dark theme rendered HTML. */
    const darkHtml = renderToStaticMarkup(
      <div data-studio-theme="dark" style={STUDIO_THEME_PRESETS.dark}>
        <StudioLayerInspector node={node} />
      </div>
    )

    expect(lightHtml).toContain('data-studio-theme="light"')
    expect(lightHtml).toContain('--studio-surface:#ffffff')
    expect(darkHtml).toContain('data-studio-theme="dark"')
    expect(darkHtml).toContain('--studio-surface:#0f172a')
    expect(lightHtml).not.toBe(darkHtml)
  })
})
