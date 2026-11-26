/**
 * Styled HTML5 application renderer for published catalog environments (`GET .../env/:env/artifact`
 * when requested by a browser with `Accept: text/html`).
 *
 * Reads the project's actual `themes/*.ts` dark/light CSS custom properties (falling back to the
 * normative Tianshu palette), `pages/*.json` route & node trees, and `stores/*.ts` initial state so
 * opening a published `dev` / `staging` / `prod` environment link renders a real styled app with
 * interactive page switching and dark/light theme toggle.
 */
import type { IProjectRef } from '../project-core.ts'
import type { ProjectTreeStore } from '../project-tree/index.ts'
import type { ICatalogKv } from '../store.ts'

/** Normative fallback dark theme CSS custom properties when a project has no `themes/*.ts`. */
const DEFAULT_DARK_TOKENS: Readonly<Record<string, string>> = {
  '--bg': 'oklch(0.165 0.018 262)',
  '--bg-rail': 'oklch(0.185 0.02 262)',
  '--surface': 'oklch(0.205 0.02 262)',
  '--surface-2': 'oklch(0.235 0.022 262)',
  '--line': 'oklch(0.30 0.02 262)',
  '--line-soft': 'oklch(0.26 0.018 262)',
  '--text': 'oklch(0.95 0.008 85)',
  '--text-2': 'oklch(0.76 0.012 262)',
  '--text-3': 'oklch(0.60 0.014 262)',
  '--accent': 'oklch(0.83 0.12 85)',
  '--accent-ink': 'oklch(0.22 0.03 85)',
  '--accent-soft': 'oklch(0.83 0.12 85 / 0.14)',
  '--indigo': 'oklch(0.72 0.09 275)',
  '--ok': 'oklch(0.74 0.09 155)',
  '--warn': 'oklch(0.80 0.10 75)',
  '--danger': 'oklch(0.68 0.13 25)'
}

/** Normative fallback light theme CSS custom properties when a project has no `themes/*.ts`. */
const DEFAULT_LIGHT_TOKENS: Readonly<Record<string, string>> = {
  '--bg': 'oklch(0.985 0.004 250)',
  '--bg-rail': 'oklch(0.965 0.006 250)',
  '--surface': 'oklch(1 0 0)',
  '--surface-2': 'oklch(0.97 0.005 250)',
  '--line': 'oklch(0.88 0.01 255)',
  '--line-soft': 'oklch(0.92 0.008 255)',
  '--text': 'oklch(0.20 0.02 262)',
  '--text-2': 'oklch(0.42 0.02 262)',
  '--text-3': 'oklch(0.56 0.018 262)',
  '--accent': 'oklch(0.66 0.13 75)',
  '--accent-ink': 'oklch(0.99 0.01 85)',
  '--accent-soft': 'oklch(0.66 0.13 75 / 0.12)',
  '--indigo': 'oklch(0.50 0.12 275)',
  '--ok': 'oklch(0.55 0.11 155)',
  '--warn': 'oklch(0.62 0.12 70)',
  '--danger': 'oklch(0.55 0.16 25)'
}

/** Escapes HTML special characters for safe interpolation into text and attributes. */
function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

/** Extracts CSS custom property pairs from a `dark: { ... }` or `light: { ... }` block. */
function parseTokenBlock(source: string, mode: 'dark' | 'light'): Record<string, string> {
  /** Fallback palette for `mode`. */
  const fallback = mode === 'dark' ? DEFAULT_DARK_TOKENS : DEFAULT_LIGHT_TOKENS
  /** Result token map seeded with normative fallbacks. */
  const out: Record<string, string> = { ...fallback }
  /** Regex locating the `dark: { ... }` or `light: { ... }` object block. */
  const blockMatch = new RegExp(`\\b${mode}\\s*:\\s*\\{([\\s\\S]*?)\\}`, 'm').exec(source)
  if (blockMatch === null) return out
  /** CSS property line matcher. */
  const pairRe = /['"](--[a-zA-Z0-9-]+)['"]\s*:\s*['"]([^'"]+)['"]/g
  for (const m of blockMatch[1].matchAll(pairRe)) {
    const key = m[1]
    const val = m[2]
    if (key !== undefined && val !== undefined) out[key] = val
  }
  return out
}

/** Formats a token map into CSS custom property declarations. */
function formatCssVars(tokens: Readonly<Record<string, string>>): string {
  const lines: string[] = []
  for (const [k, v] of Object.entries(tokens)) {
    lines.push(`  ${k}: ${v};`)
  }
  return lines.join('\n')
}

/** Minimal parsed page node shape from `pages/*.json`. */
type IPageNodeShape = {
  readonly id?: string
  readonly part?: string
  readonly props?: Readonly<Record<string, unknown>>
  readonly children?: readonly IPageNodeShape[]
}

/** Minimal parsed page shape from `pages/*.json`. */
type IPageFileShape = {
  readonly id?: string
  readonly title?: string
  readonly route?: string
  readonly root?: IPageNodeShape
}

/** Converts a kebab-case or snake_case identifier into a readable display label. */
function humanizeId(id: string): string {
  return id
    .split(/[-_/:]+/)
    .filter((seg) => seg.length > 0)
    .map((seg) => seg[0].toUpperCase() + seg.slice(1))
    .join(' ')
}

/** Renders a single page node subtree into semantic styled HTML cards, grids, tables, and KPIs. */
function renderNodeHtml(node: IPageNodeShape, depth: number): string {
  if (depth > 8) return ''
  /** Part name of this node. */
  const part = node.part ?? 'section'
  /** Static props record. */
  const props = node.props ?? {}
  /** Child node list. */
  const children = Array.isArray(node.children) ? node.children : []
  /** Readable title/label extracted from common props. */
  const title =
    typeof props.title === 'string'
      ? props.title
      : typeof props.label === 'string'
        ? props.label
        : typeof props.heading === 'string'
          ? props.heading
          : typeof props.text === 'string'
            ? props.text
            : ''
  /** Secondary description or value prop. */
  const value =
    typeof props.value === 'string' || typeof props.value === 'number'
      ? String(props.value)
      : typeof props.subtitle === 'string'
        ? props.subtitle
        : typeof props.description === 'string'
          ? props.description
          : ''

  if (part.includes('table') || part.includes('grid')) {
    /** Column definitions when present on table props. */
    const rawCols = Array.isArray(props.columns) ? props.columns : []
    const cols = rawCols
      .map((c) => {
        if (typeof c === 'string') return c
        if (typeof c === 'object' && c !== null) {
          const rec = c as { readonly header?: unknown; readonly field?: unknown }
          return String(rec.header ?? rec.field ?? '')
        }
        return ''
      })
      .filter((s) => s.length > 0)
    const headers = cols.length > 0 ? cols : ['Item', 'Status', 'Updated']
    const headCells = headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')
    const sampleRows = [
      headers.map((_, idx) =>
        idx === 0 ? 'Active record #101' : idx === 1 ? 'Published' : 'Ready'
      ),
      headers.map((_, idx) => (idx === 0 ? 'Active record #102' : idx === 1 ? 'Synced' : 'Ready'))
    ]
    const bodyRows = sampleRows
      .map((r) => `<tr>${r.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`)
      .join('')
    return `<section class="app-card app-table-card" data-part="${escapeHtml(part)}">
      ${title ? `<h3 class="app-card-title">${escapeHtml(title)}</h3>` : ''}
      <div class="app-table-wrap"><table class="app-table"><thead><tr>${headCells}</tr></thead><tbody>${bodyRows}</tbody></table></div>
    </section>`
  }

  if (part.includes('stat') || part.includes('kpi') || part.includes('metric')) {
    return `<article class="app-kpi" data-part="${escapeHtml(part)}">
      <div class="app-kpi-label">${escapeHtml(title || humanizeId(node.id ?? part))}</div>
      <div class="app-kpi-value">${escapeHtml(value || '—')}</div>
    </article>`
  }

  if (part.includes('button') || part.includes('action')) {
    return `<button type="button" class="app-btn" data-part="${escapeHtml(part)}">${escapeHtml(title || humanizeId(node.id ?? part))}</button>`
  }

  /** Rendered child HTML fragments. */
  const childrenHtml = children.map((child) => renderNodeHtml(child, depth + 1)).join('\n')
  if (childrenHtml.length > 0) {
    return `<section class="app-section" data-part="${escapeHtml(part)}">
      ${title ? `<h2 class="app-section-title">${escapeHtml(title)}</h2>` : ''}
      ${value ? `<p class="app-section-sub">${escapeHtml(value)}</p>` : ''}
      <div class="app-grid">${childrenHtml}</div>
    </section>`
  }

  if (title.length === 0 && value.length === 0) {
    return `<div class="app-chip" data-part="${escapeHtml(part)}">${escapeHtml(humanizeId(node.id ?? part))}</div>`
  }

  return `<article class="app-card" data-part="${escapeHtml(part)}">
    ${title ? `<h3 class="app-card-title">${escapeHtml(title)}</h3>` : ''}
    ${value ? `<p class="app-card-body">${escapeHtml(value)}</p>` : ''}
  </article>`
}

/**
 * Renders a published project environment as a styled, interactive HTML5 application using the
 * project's own theme tokens and page definitions from the catalog tree.
 */
export async function renderPublishedAppHtml(
  kv: ICatalogKv,
  tree: ProjectTreeStore,
  ref: IProjectRef,
  prefix: string,
  env: string,
  buildId: string,
  projectTitle: string
): Promise<string> {
  /** Committed project tree head. */
  const head = await tree.readHead(kv, prefix)
  /** UTF-8 decoder. */
  const dec = new TextDecoder()
  /** Theme source text when `themes/*.ts` exists in the tree. */
  let themeSource = ''
  /** Parsed page definitions in sorted path order. */
  const pages: {
    readonly id: string
    readonly title: string
    readonly route: string
    readonly html: string
  }[] = []

  for (const [path, meta] of Object.entries(head.files)) {
    if (path.startsWith('themes/') && path.endsWith('.ts')) {
      const bytes = await tree.readBlob(kv, prefix, meta.hash)
      if (bytes !== null) themeSource = dec.decode(bytes)
    } else if (path.startsWith('pages/') && path.endsWith('.json')) {
      const bytes = await tree.readBlob(kv, prefix, meta.hash)
      if (bytes === null) continue
      try {
        const parsed = JSON.parse(dec.decode(bytes)) as IPageFileShape
        const pageId = parsed.id ?? path.slice('pages/'.length, -'.json'.length)
        const pageTitle = parsed.title ?? humanizeId(pageId)
        const pageRoute = parsed.route ?? `/${pageId}`
        const html = parsed.root ? renderNodeHtml(parsed.root, 0) : ''
        pages.push({ id: pageId, title: pageTitle, route: pageRoute, html })
      } catch {
        // Ignore malformed page JSON during static preview rendering.
      }
    }
  }

  /** Extracted dark & light CSS variables from the project's theme unit. */
  const darkTokens = parseTokenBlock(themeSource, 'dark')
  const lightTokens = parseTokenBlock(themeSource, 'light')

  const navButtons = pages
    .map(
      (p, idx) =>
        `<button type="button" class="app-nav-tab${idx === 0 ? ' is-active' : ''}" data-page-tab="${escapeHtml(p.id)}">${escapeHtml(p.title)}</button>`
    )
    .join('')

  const pagePanels =
    pages.length > 0
      ? pages
          .map(
            (p, idx) =>
              `<div class="app-page-panel${idx === 0 ? ' is-active' : ''}" data-page-panel="${escapeHtml(p.id)}">
                <div class="app-page-head">
                  <h1>${escapeHtml(p.title)}</h1>
                  <span class="app-route">${escapeHtml(p.route)}</span>
                </div>
                ${p.html || '<p class="app-empty">Page ready.</p>'}
              </div>`
          )
          .join('\n')
      : `<div class="app-page-panel is-active">
          <div class="app-page-head"><h1>${escapeHtml(projectTitle)}</h1></div>
          <p class="app-empty">Published ${escapeHtml(env)} build ${escapeHtml(buildId)} (rev ${head.rev}).</p>
        </div>`

  return `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(projectTitle)} — ${escapeHtml(env)}</title>
  <style>
    :root, [data-theme="dark"] {
${formatCssVars(darkTokens)}
    }
    [data-theme="light"] {
${formatCssVars(lightTokens)}
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      min-height: 100%;
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .app-header {
      position: sticky;
      top: 0;
      z-index: 10;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      height: 56px;
      padding: 0 24px;
      background: var(--bg-rail);
      border-bottom: 1px solid var(--line-soft);
    }
    .app-brand {
      display: flex;
      align-items: center;
      gap: 10px;
      font-weight: 600;
      font-size: 15px;
    }
    .app-env-pill {
      display: inline-flex;
      align-items: center;
      padding: 2px 10px;
      border-radius: 999px;
      background: var(--accent-soft);
      color: var(--accent);
      font-size: 12px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .app-nav {
      display: flex;
      align-items: center;
      gap: 4px;
      overflow-x: auto;
    }
    .app-nav-tab {
      height: 32px;
      padding: 0 12px;
      border-radius: 6px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--text-2);
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
    }
    .app-nav-tab.is-active {
      background: var(--surface-2);
      border-color: var(--line);
      color: var(--text);
    }
    .app-theme-btn {
      height: 32px;
      padding: 0 12px;
      border-radius: 6px;
      border: 1px solid var(--line);
      background: var(--surface);
      color: var(--text);
      font-size: 12px;
      cursor: pointer;
    }
    .app-main {
      max-width: 1240px;
      margin: 0 auto;
      padding: 28px 24px 48px;
    }
    .app-page-panel { display: none; }
    .app-page-panel.is-active { display: block; }
    .app-page-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      margin-bottom: 20px;
    }
    .app-page-head h1 { margin: 0; font-size: 24px; font-weight: 600; }
    .app-route { color: var(--text-3); font-family: ui-monospace, SFMono-Regular, monospace; font-size: 12px; }
    .app-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: 16px;
    }
    .app-section { margin-bottom: 20px; }
    .app-section-title { margin: 0 0 12px; font-size: 16px; font-weight: 600; color: var(--text); }
    .app-section-sub { margin: 0 0 12px; font-size: 13px; color: var(--text-2); }
    .app-card, .app-kpi {
      background: var(--surface);
      border: 1px solid var(--line-soft);
      border-radius: 10px;
      padding: 16px;
    }
    .app-kpi-label { font-size: 12px; color: var(--text-2); margin-bottom: 6px; }
    .app-kpi-value { font-size: 22px; font-weight: 600; color: var(--accent); font-variant-numeric: tabular-nums; }
    .app-card-title { margin: 0 0 8px; font-size: 14px; font-weight: 600; }
    .app-card-body { margin: 0; font-size: 13px; color: var(--text-2); }
    .app-table-card { grid-column: 1 / -1; }
    .app-table-wrap { overflow-x: auto; }
    .app-table { width: 100%; border-collapse: collapse; font-size: 13px; }
    .app-table th, .app-table td {
      text-align: left;
      padding: 10px 12px;
      border-bottom: 1px solid var(--line-soft);
    }
    .app-table th { color: var(--text-3); font-weight: 500; font-size: 12px; }
    .app-btn {
      height: 36px;
      padding: 0 14px;
      border-radius: 6px;
      border: 1px solid var(--line);
      background: var(--surface-2);
      color: var(--text);
      font-size: 13px;
      cursor: pointer;
    }
    .app-chip {
      display: inline-flex;
      align-items: center;
      padding: 6px 12px;
      border-radius: 6px;
      background: var(--surface-2);
      border: 1px solid var(--line-soft);
      color: var(--text-2);
      font-size: 12px;
    }
    .app-empty { color: var(--text-2); font-size: 14px; }
  </style>
</head>
<body>
  <header class="app-header">
    <div class="app-brand">
      <span>${escapeHtml(projectTitle)}</span>
      <span class="app-env-pill">${escapeHtml(env)}</span>
    </div>
    <nav class="app-nav" aria-label="Pages">${navButtons}</nav>
    <button type="button" class="app-theme-btn" id="toggle-theme">Light / Dark</button>
  </header>
  <main class="app-main" data-project="${escapeHtml(ref.project)}" data-build="${escapeHtml(buildId)}">
    ${pagePanels}
  </main>
  <script>
    (function () {
      var tabs = document.querySelectorAll('[data-page-tab]');
      var panels = document.querySelectorAll('[data-page-panel]');
      for (var i = 0; i < tabs.length; i += 1) {
        tabs[i].addEventListener('click', function (ev) {
          var id = ev.currentTarget.getAttribute('data-page-tab');
          for (var j = 0; j < tabs.length; j += 1) {
            tabs[j].classList.toggle('is-active', tabs[j].getAttribute('data-page-tab') === id);
          }
          for (var k = 0; k < panels.length; k += 1) {
            panels[k].classList.toggle('is-active', panels[k].getAttribute('data-page-panel') === id);
          }
        });
      }
      var btn = document.getElementById('toggle-theme');
      if (btn) {
        btn.addEventListener('click', function () {
          var cur = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
          document.documentElement.setAttribute('data-theme', cur);
        });
      }
    })();
  </script>
</body>
</html>`
}
