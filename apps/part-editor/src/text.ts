import { TsHeader } from '@migaia/part-contract'
/**
 * Canonical strings of the 5174 editor application: CLI usage, page shell, the single 404 page,
 * session cookie, forwarding headers and signing parameters. Every other module imports from here.
 */

/** Usage printed for invalid arguments. */
export const USAGE =
  'usage: bun src/main.ts serve --service <catalog url> --editor-origin <url> [--dev-server <vite url>] [--app-client-file <path>] [--port 0]'

/** Global the page reads its configuration (`{ api }`) from; set by the served HTML. */
export const CONFIG_GLOBAL = '__PART_EDITOR__'

/** Message of a failed page bundle; the bundler logs are on `errors`. */
export const BUNDLE_FAILED = 'editor bundle failed'

/** Message when neither `PART_APP_CLIENT` nor `--app-client-file` gives an app client credential. */
export const APP_CLIENT_MISSING =
  'editor app client credential missing (PART_APP_CLIENT or --app-client-file)'

/** Path of the bundled page module. */
export const APP_PATH = '/app.js'

/** Path of the compiled Tailwind v4 + shadcn theme stylesheet. */
export const CSS_PATH = '/app.css'

/** Browser storage key persisting the user's editor theme preference (`system` | `dark` | `light`). */
export const THEME_STORAGE_KEY = 'tianshu:editor-theme'

/** Browser storage key persisting the user's editor locale preference (`en` | `zh`). */
export const LOCALE_STORAGE_KEY = 'tianshu:editor-locale'

/** Same-origin forwarding prefix of the page transport. */
export const API_PREFIX = '/api'

/** Entry redemption path. */
export const LAUNCH_PATH = '/launch'

/** Prefix of signed asset addresses. */
export const ASSET_PREFIX = '/a/'

/** Same-origin prefix mounting the proxied project preview app when `--dev-server` is set. */
export const PREVIEW_PREFIX = '/__preview'

/** WebSocket path carrying Vite HMR frames for the self-hosted editor UI in `--dev` mode. */
export const EDITOR_DEV_HMR_WS_PATH = '/__editor_hmr'

/** Environment variable holding the app client credential. */
export const APP_CLIENT_ENV = 'PART_APP_CLIENT'

/** Session cookie of the 5174 editor (5176 uses `part_console_sid`). */
export const SESSION_COOKIE = 'part_editor_sid'

/** Fixed attributes of the session cookie (always `Secure`; loopback counts as secure). */
export const COOKIE_ATTRIBUTES = 'HttpOnly; Secure; SameSite=Strict; Path=/'

/**
 * Headers and `TS-Authorization` schemes of the service identity contract. The names come from the
 * contract package; the schemes are spelled here because the editor server speaks that contract.
 */
export const CatalogHeader = {
  authorization: TsHeader.authorization,
  sessionSet: TsHeader.sessionSet,
  sessionMaxAge: TsHeader.sessionMaxAge,
  sessionClear: TsHeader.sessionClear,
  appClient: TsHeader.appClient,
  clientAddress: TsHeader.clientAddress,
  schemeSession: 'Session ',
  schemeAppClient: 'AppClient '
} as const

/** Catalog error codes that end the editor session. */
export const EndingCode = {
  authRequired: 'AUTH_REQUIRED',
  scopeNotFound: 'SCOPE_NOT_FOUND'
} as const

/** HKDF parameters of the signed asset address keys; fixed so addresses survive restarts. */
export const SigningText = {
  salt: 'part-editor/asset-url/v1',
  masterInfo: 'part-editor asset-url master',
  encryptInfo: 'part-editor asset-url encrypt',
  nonceInfo: 'part-editor asset-url nonce'
} as const

/**
 * The single 404 page: every unauthenticated answer is these bytes. The inline script redeems a
 * `#ticket=` fragment: it removes the ticket from the address first, posts it to `/launch` and goes
 * to the returned editor address; on failure the page stays as it is.
 */
export const NOT_FOUND_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Not found</title></head><body><h1>Not found</h1><script>(function(){var h=location.hash;var s=location.search;var i=h.indexOf('ticket=');if(i<0)return;var t=decodeURIComponent(h.slice(i+7).split('&')[0]);history.replaceState(null,'',location.pathname);fetch('${LAUNCH_PATH}'+s,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ticket:t}),credentials:'same-origin'}).then(function(r){return r.ok?r.json():null}).then(function(b){if(b&&typeof b.url==='string')location.replace(b.url)}).catch(function(){})})()</script></body></html>`

/**
 * Clean loading shell served on `GET /launch`: redeems `#ticket=` immediately without ever flashing
 * a "Not found" heading or a raw project slug.
 */
export const LAUNCH_HTML = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>天枢</title><style>html,body{margin:0;height:100%;display:grid;place-items:center;background:#0b0c0e;color:#9ca3af;font:13px/1.5 system-ui,sans-serif}</style></head><body><div data-testid="editor-launching">正在打开编辑器…</div><script>(function(){var h=location.hash;var s=location.search;var i=h.indexOf('ticket=');if(i<0)return;var t=decodeURIComponent(h.slice(i+7).split('&')[0]);history.replaceState(null,'',location.pathname);fetch('${LAUNCH_PATH}'+s,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ticket:t}),credentials:'same-origin'}).then(function(r){return r.ok?r.json():null}).then(function(b){if(b&&typeof b.url==='string')location.replace(b.url)}).catch(function(){})})()</script></body></html>`

/**
 * Page base style: the body takes the shadcn theme's background and text colours (the tokens the
 * shadcn plugin declares for light and dark), with no margin, so both color schemes differ; the
 * page, the router outlet's wrappers and the shell fill the viewport, so the shell's regions (and
 * the canvas frame in its stage) get the full height: the nested body layout fills its region and
 * the canvas frame takes the stage height left by the hints above it.
 */
export const PAGE_CSS =
  'html,body{height:100%}body{margin:0;background:var(--background);color:var(--foreground);font-family:system-ui,sans-serif}' +
  '#app,#app [data-router-outlet],#app [data-router-consumed],#app [data-part-blueprint],#app [data-part-address="wb-shell"],#app [data-part-region="body"]>*{height:100%}' +
  '#app [data-part-region="stage"]{display:flex;flex-direction:column}#app [data-part-region="stage"]>iframe{flex:1 1 auto;min-height:0}' +
  '#app main:has(>iframe[data-testid="live-preview-iframe"]),#app main:has(>iframe[title="Live preview"]){position:relative;display:flex;flex:1 1 auto;min-height:480px;overflow:hidden}' +
  '#app iframe[data-testid="live-preview-iframe"],#app iframe[title="Live preview"]{width:100%;height:100%;min-height:480px;border:0;display:block}'

/**
 * Non-recursive fallback document returned by `/__preview/` when no project build or dev server
 * exists yet.
 */
export const PREVIEW_UNAVAILABLE_HTML =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Preview unavailable</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;background:oklch(0.17 0.02 260);color:oklch(0.95 0.006 250)}main{max-width:420px;padding:24px;border:1px solid oklch(0.28 0.02 260);border-radius:10px;background:oklch(0.2 0.02 260)}h1{margin:0 0 8px;font-size:15px}p{margin:0;font-size:13px;color:oklch(0.7 0.015 255)}</style></head><body><main data-testid="preview-unavailable"><h1>Project preview not running</h1><p>Start a project dev server or publish a dev build to preview live pages.</p></main></body></html>'

/**
 * Plain answer to a preview script, style or module request while the project preview is down. It
 * is not HTML, so the browser reports a load failure the preview client retries, not a MIME type
 * error. Read by `previewUnavailable`.
 */
export const PREVIEW_UNAVAILABLE_TEXT = 'Project preview not running'

/** Inline zero-FOUC bootstrap script applying persisted theme before first paint. */
const THEME_INIT_SCRIPT = `(function(){try{var k='${THEME_STORAGE_KEY}';var v=localStorage.getItem(k)||'system';var d=v==='dark'||(v==='system'&&window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches);var t=d?'dark':'light';document.documentElement.dataset.theme=t;document.documentElement.classList.toggle('dark',d)}catch(e){}})()`

/** Page shell: zero-FOUC theme init, compiled stylesheet, configuration global, and bundled module. */
export function pageHtml(config: unknown): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Part editor</title><script>${THEME_INIT_SCRIPT}</script><link rel="stylesheet" href="${CSS_PATH}"><style>${PAGE_CSS}</style></head><body><div id="app"></div><script>window.${CONFIG_GLOBAL}=${JSON.stringify(config).replace(/</g, '\\u003c')}</script><script type="module" src="${APP_PATH}"></script></body></html>`
}

/**
 * Vite `--dev` mode page shell: zero-FOUC theme init, page CSS, config global, and HMR module
 * entry.
 */
export function devPageHtml(config: unknown, entrySrc: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Part editor</title><script>${THEME_INIT_SCRIPT}</script><style>${PAGE_CSS}</style></head><body><div id="app"></div><script>window.${CONFIG_GLOBAL}=${JSON.stringify(config).replace(/</g, '\\u003c')}</script><script type="module" src="${entrySrc}"></script></body></html>\n`
}

/** Localized loading text shown if `/launch` renders inside the client bootstrap bundle. */
export const OPENING_EDITOR_TEXT: Readonly<Record<'en' | 'zh', string>> = {
  en: 'Opening editor…',
  zh: '正在打开编辑器…'
}

/**
 * JSON `error` returned with HTTP 409 to a tab still open on a project other than the session's.
 * The editor shows it in its status line, so it is localized by the page's `lang`.
 */
export const OTHER_PROJECT_TEXT: Readonly<Record<'en' | 'zh', string>> = {
  en: 'Another project is open in another tab; open this one again from the console',
  zh: '已在其他标签页打开另一个项目，请从控制台重新打开此项目'
}

/** Localized fallback labels embedded in the single-part hover preview runtime. */
export const PreviewFallbackText = {
  en: { sample: 'Example content', empty: 'No preview' },
  zh: { sample: '示例内容', empty: '暂无预览' }
} as const

/** Canonical server-side HTTP error messages and diagnostic log prefixes for `EditorServer`. */
export const ServerText = {
  /**
   * JSON `error` returned with HTTP 404 for a studio API route or preview helper that does not
   * exist.
   */
  notFound: 'Not found',
  /** JSON `error` returned with HTTP 502 when catalog `auth.logout` cannot be reached. */
  catalogLogoutFailed: 'Catalog logout request failed',
  /** JSON `error` returned with HTTP 400 when `mode=local` passes a non-loopback origin. */
  localDevOriginNotLoopback: 'Local devOrigin must be loopback',
  /** JSON `error` returned with HTTP 400 when `mode=local` passes an unparseable URL. */
  localDevOriginInvalid: 'Invalid local devOrigin URL',
  /**
   * JSON `error` returned with HTTP 409 (`PAGE_CONFLICT`) when a whole page write is based on a
   * revision older than another author's change to that page; the editor reloads the page instead.
   */
  pageConflict: 'The page changed since it was loaded; reload it before editing',
  /**
   * JSON `error` returned with HTTP 409 (`UNIT_EXISTS`) when a new page would replace an existing
   * one; names the page by id so the server file path stays private.
   */
  pageExists: (id: string): string => `Page already exists: ${id}`,
  /**
   * JSON `error` returned with HTTP 409 (`UNIT_EXISTS`) when a new unit would replace an existing
   * unit of the same kind and id; names the unit so the server file path stays private.
   */
  unitExists: (kind: string, id: string): string => `Unit already exists: ${kind}:${id}`,
  /** Log prefix reporting a caught server-side failure with its original `cause`. */
  operationFailed: (operation: string): string => `part-editor: ${operation} failed`
} as const

/** Error messages of the editor's workspace resolution (`part.editor` codes). */
export const WorkspaceText = {
  /** Message of `INVALID_SLUG`: which slug kind was rejected and its value. */
  invalidSlug: (kind: 'org/tenant' | 'project', value: string): string =>
    `invalid ${kind} slug "${value}"`,
  /** Message of `WORKSPACE_ESCAPE`: the resolved root and the workspace it left. */
  workspaceEscape: (root: string, base: string): string =>
    `resolved project root "${root}" escapes workspace "${base}"`
} as const

/** Project editor path `/t/<tenant>/w/<workspace>/p/<project>/e`, with an optional sub-page. */
const PROJECT_EDITOR_PATH = /^(\/t\/[^/]+\/w\/[^/]+\/p\/[^/]+\/e)(?:\/.*)?$/

/** Base the standalone studio mounts under. */
const STUDIO_BASE = '/studio'

/**
 * True when `path` is an editor page (shared by the server route and the client entries): the root,
 * or a project editor page or sub-page.
 */
export function isEditorPagePath(path: string): boolean {
  return path === '/' || PROJECT_EDITOR_PATH.test(path)
}

/**
 * True when `path` names a project editor page of a project other than `project`'s. The root and
 * paths outside the project pages name no project, so they never mismatch.
 */
export function namesOtherProject(
  path: string,
  project: { readonly tenant: string; readonly workspace: string; readonly project: string }
): boolean {
  /** Project page path named by `path`. */
  const named = PROJECT_EDITOR_PATH.exec(path)?.[1]
  return named !== undefined && named !== projectEditorPath(project)
}

/** Editor page path of a project; every id is encoded. */
export function projectEditorPath(project: {
  readonly tenant: string
  readonly workspace: string
  readonly project: string
}): string {
  return `/t/${encodeURIComponent(project.tenant)}/w/${encodeURIComponent(project.workspace)}/p/${encodeURIComponent(project.project)}/e`
}

/**
 * Router base for `path`: `/studio` for the standalone studio, the project's `/e` path for a
 * project editor page or sub-page, else `/`.
 */
export function editorBasepath(path: string): string {
  if (path.startsWith(STUDIO_BASE)) return STUDIO_BASE
  return PROJECT_EDITOR_PATH.exec(path)?.[1] ?? '/'
}
