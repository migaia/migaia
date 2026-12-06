import { TsHeader } from '@migaia/part-contract'
/**
 * Canonical strings of the 5176 console: command line usage, server messages, the page shell and
 * its security headers, the session cookie and catalog headers, route paths, blueprint ids and
 * automation hooks. User-visible page text lives in `src/messages/<locale>.ts`.
 */
/** Default BCP-47 locale of the console HTML shell. */
const CONSOLE_HTML_LANG = 'zh-CN'
/** Default document title of the console HTML shell. */
const CONSOLE_DEFAULT_TITLE = 'Part Console'

/** Usage printed (exit code 2) for missing, conflicting or unknown arguments. */
export const USAGE =
  'usage: bun src/main.ts serve --service <catalog url> [--app-client-file <path>] [--port 0] [--dev]\n' +
  'The app client credential comes from exactly one of PART_APP_CLIENT or --app-client-file.'

/** Environment variable holding the console's app client credential (same name as on 5174). */
export const APP_CLIENT_ENV = 'PART_APP_CLIENT'

/**
 * Server-side messages of the console. They reach the server log or the coded error bodies the page
 * decodes like catalog refusals; the page shows the workbench text for the code.
 */
export const ConsoleServerText = {
  /** Message of the startup failure when the page bundle does not build; logs are on `errors`. */
  bundleFailed: 'console page bundle failed to build',
  /** Body message of a path below `/api/` that is not on the forwarding whitelist. */
  apiRouteUnknown: 'unknown console api route',
  /** Body message of a write whose `Origin` is missing or is not the console origin. */
  originRejected: 'request origin is not the console origin',
  /** Body message when the catalog cannot be reached; the outcome of the request is unknown. */
  upstreamUnavailable: 'catalog service unavailable; the result is unknown',
  /** Server log prefix of an upstream connection failure (the detail never reaches the page). */
  upstreamLog: 'part-console: catalog request failed:',
  /** Body message when the internal Vite dev server cannot be reached in `--dev` mode. */
  devViteUnavailable: 'console dev server unavailable',
  /** Server log prefix when forwarding to the internal Vite dev server fails in `--dev` mode. */
  devViteLog: 'part-console: dev vite request failed:'
} as const

/** Path of the Vite dev entry module written inside the temporary dev bridge directory. */
export const DEV_ENTRY_PATH = '/_console_entry.tsx'

/** Path of the bundled page module. */
export const APP_PATH = '/app.js'

/** Path of the compiled console stylesheet. */
export const APP_CSS_PATH = '/app.css'

/** Path of the synchronous pre-paint theme & locale initializer script (same-origin, CSP-safe). */
export const THEME_INIT_PATH = '/theme-init.js'

/** Synchronous pre-paint script applying persisted theme and locale before first paint (zero FOUC). */
export const THEME_INIT_SCRIPT =
  '(function(){try{var d=document.documentElement;' +
  'var m=localStorage.getItem("tianshu:theme")||"dark";' +
  'var dark=m==="dark"||(m==="system"&&window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches);' +
  'd.classList.toggle("dark",dark);d.setAttribute("data-theme",dark?"dark":"light");d.setAttribute("data-theme-mode",m);' +
  'var b={zh:"zh-CN",en:"en"}[localStorage.getItem("tianshu:locale")||""];' +
  'if(b)d.setAttribute("lang",b);}catch(e){}})();'

/** Same-origin forwarding prefix; the workbench `api` option of the page. */
export const API_PREFIX = '/api'

/** Name of the console session cookie (5174 uses `part_editor_sid`; each app reads only its own). */
export const SESSION_COOKIE = 'part_console_sid'

/** Fixed cookie attributes: always `Secure` (loopback counts as a secure context), no `Domain`. */
export const COOKIE_ATTRIBUTES = 'HttpOnly; Secure; SameSite=Lax; Path=/'

/**
 * Session headers of the catalog identity contract. The catalog owns them; the console speaks the
 * same HTTP contract and never forwards them to the browser.
 */
export const ConsoleSessionHeader = {
  /** Issued session id; written into the cookie. */
  set: TsHeader.sessionSet,
  /** Lifetime in seconds of the issued or slid session. */
  maxAge: TsHeader.sessionMaxAge,
  /** `1` when the session ended; the cookie is cleared. */
  clear: TsHeader.sessionClear
} as const

/**
 * Credential headers and `TS-Authorization` schemes of calls to the catalog, plus the client
 * address and agent the console reports for every forwarded request.
 */
export const CatalogHeader = {
  /** The credential of the call: a user session, or the app client when there is none. */
  authorization: TsHeader.authorization,
  /** App client credential beside a user session. */
  appClient: TsHeader.appClient,
  /** Browser connection address seen by the console. */
  clientAddress: TsHeader.clientAddress,
  /** Browser `user-agent`. */
  clientAgent: TsHeader.clientAgent,
  /** Scheme of a user session credential. */
  schemeSession: 'Session ',
  /** Scheme of the app client credential when the request carries no session. */
  schemeAppClient: 'AppClient '
} as const

/** Id of the page's mount element. */
export const CONSOLE_ROOT_ID = 'console'

/** Id of the JSON data block holding the page configuration `{ dev }`. */
export const CONSOLE_CONFIG_ID = 'console-config'

/** Page configuration written into the JSON data block; never carries a credential. */
export type IConsolePageConfig = { readonly dev: boolean }

/**
 * Content-Security-Policy of the page: no inline script; inline styles are allowed because the dom
 * plugin writes part styles into the `local` layer.
 */
export const CONTENT_SECURITY_POLICY =
  "default-src 'self'; connect-src 'self' http://127.0.0.1:* http://localhost:*; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"

/**
 * Dev-mode Content-Security-Policy allowing Vite's `@react-refresh` inline preamble and loopback
 * HMR WebSocket connections while preserving `frame-ancestors 'none'` and `form-action 'self'`.
 */
export const DEV_CONTENT_SECURITY_POLICY =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; connect-src 'self' http://127.0.0.1:* http://localhost:* ws://127.0.0.1:* ws://localhost:*; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"

/** Headers of every production page response. */
export const PAGE_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  'content-type': 'text/html; charset=utf-8',
  'content-security-policy': CONTENT_SECURITY_POLICY,
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff'
})

/** Headers of every `--dev` Vite HMR page response. */
export const DEV_PAGE_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  'content-type': 'text/html; charset=utf-8',
  'content-security-policy': DEV_CONTENT_SECURITY_POLICY,
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff'
})

/**
 * Page base style: the body takes the shadcn theme tokens, and the mount element and the router
 * outlet fill the viewport so layout regions get the full height.
 */
export const PAGE_CSS =
  'html,body{height:100%}body{margin:0;background:var(--background);color:var(--foreground);font-family:system-ui,sans-serif}' +
  `#${CONSOLE_ROOT_ID}{min-height:100%}`

/**
 * Route paths of the console (hash routes). The table is the public route contract of the console
 * application; the `<section>`, `<category>` and `<module>` keys are compile-time constants.
 */
export const ConsoleRoute = {
  /** Workbench same-origin api prefix (plugin option `api`). */
  api: API_PREFIX,
  /** Login page; also the workbench `loginRoute`. */
  login: '/login',
  signup: '/signup',
  forgot: '/forgot',
  reset: '/reset/:token',
  invite: '/invite/:token',
  email: '/email/:token',
  root: '/',
  tenant: '/t/:tenant',
  members: '/t/:tenant/members',
  tenantSettings: '/t/:tenant/settings',
  me: '/me',
  workspace: '/t/:tenant/w/:workspace',
  project: '/t/:tenant/w/:workspace/p/:project',
  outbox: '/dev/outbox',
  /** Workshop modules (ten, fixed order). */
  module: {
    overview: 'overview',
    pages: 'pages',
    materials: 'materials',
    assets: 'assets',
    data: 'data',
    releases: 'releases',
    history: 'history',
    access: 'access',
    audit: 'audit',
    settings: 'settings'
  },
  /** Workspace sections (six, fixed order). */
  workspaceSection: {
    settings: 'settings',
    access: 'access',
    materials: 'materials',
    graph: 'graph',
    drafts: 'drafts',
    audit: 'audit'
  },
  /** Personal page sections (four, fixed order). */
  meSection: {
    profile: 'profile',
    sessions: 'sessions',
    tokens: 'tokens',
    tenants: 'tenants'
  },
  /** Material categories without a workspace-scope page (assets are per project, blueprints too). */
  workspaceMaterialExcluded: ['asset', 'blueprint']
} as const

/** Blueprint ids of the fixed pages (generated pages are named by their generator). */
export const ConsoleBlueprint = {
  shell: 'console',
  /** `/`: moves on to the default tenant once `auth.me` answered. */
  root: 'root',
  login: 'login',
  signup: 'signup',
  forgot: 'forgot-password',
  reset: 'reset-password',
  invite: 'invite',
  workspaces: 'workspaces',
  members: 'tenant-members',
  tenantSettings: 'tenant-settings',
  emailConfirm: 'email-confirm',
  projects: 'projects',
  notFound: 'not-found',
  outbox: 'outbox',
  /** Generated id prefixes. */
  workspacePrefix: 'workspace-',
  workspaceMaterialPrefix: 'workspace-material-',
  workshopPrefix: 'workshop-',
  workshopMaterialPrefix: 'workshop-material-',
  mePrefix: 'me-'
} as const

/** Automation hooks of the console's own blueprints (data-layer keys, without `data-`). */
export const ConsoleHook = {
  /** Outbox container. */
  outbox: 'console-outbox',
  /** One mail; value is the mail id. */
  mail: 'console-mail',
  /** Normalised recipient of one mail. */
  to: 'to',
  /** Mail kind (`invite`, `reset`, `emailChange`, `emailChangeNotice`). */
  kind: 'kind',
  /** Locale switcher menu trigger in the header. */
  locale: 'console-locale',
  /** One locale option item in the locale switcher (`zh-CN` or `en`). */
  localeOption: 'console-locale-option'
} as const

/**
 * Fixed node ids of the pages that can show the not-found notice. Ids name address segments, so the
 * not-found page and the scoped pages give the notice one address and identical markup (the
 * not-found clause requires the same DOM for an unknown route and a hidden scope).
 */
export const ConsoleNode = {
  /** Root node of the not-found page and of every scoped page. */
  root: 'page',
  /** Wrapper of the not-found notice. */
  notice: 'not-found'
} as const

/** Workbench fragments the console builders place by id (consumers: `blueprints/build.ts`). */
export const ConsoleFragment = {
  /** The notice of an unknown route or a hidden scope. */
  notFound: 'wbf-notice-not-found@1'
} as const

/** Ids the console defines itself: the dev outbox derive and the dev plugins. */
export const ConsoleId = {
  /** Derive of the outbox rows. */
  outboxRows: 'console.outbox-rows@1',
  /** Resource of the development outbox command. */
  outboxResource: 'cmd.dev.outbox@1',
  /**
   * Scope probe of project pages: a project read the catalog refuses with `SCOPE_NOT_FOUND` when
   * the project is missing, deleted, invisible or in a tenant the caller is not in. Same params as
   * the overview's read, so the overview shares the entry.
   */
  projectProbe: 'cmd.release.history@1',
  /** Scope probe of workspace pages: the workspace's project list (same refusal for the workspace). */
  workspaceProbe: 'cmd.org.listProjects@1',
  /** Pages plugin name. */
  pagesPlugin: 'console-pages',
  /** Outbox plugin name. */
  outboxPlugin: 'console-outbox',
  /** Project name. */
  project: 'part-console'
} as const

/** Escapes `<` so a JSON data block cannot close its script element. */
function scriptSafe(json: string): string {
  return json.replace(/</g, '\\u003c')
}

/** Page shell: pre-paint theme script, stylesheet, JSON config block (no inline script), and bundle. */
export function pageHtml(config: IConsolePageConfig): string {
  return `<!doctype html><html lang="${CONSOLE_HTML_LANG}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${CONSOLE_DEFAULT_TITLE}</title><script src="${THEME_INIT_PATH}"></script><link rel="stylesheet" href="${APP_CSS_PATH}"><style>${PAGE_CSS}</style></head><body><div id="${CONSOLE_ROOT_ID}"></div><script type="application/json" id="${CONSOLE_CONFIG_ID}">${scriptSafe(JSON.stringify(config))}</script><script type="module" src="${APP_PATH}"></script></body></html>`
}

/** Dev HTML shell transformed by the shared Vite dev server with React Fast Refresh & HMR. */
export function pageDevHtml(): string {
  return `<!doctype html><html lang="${CONSOLE_HTML_LANG}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${CONSOLE_DEFAULT_TITLE}</title><script src="${THEME_INIT_PATH}"></script><style>${PAGE_CSS}</style></head><body><div id="${CONSOLE_ROOT_ID}"></div><script type="application/json" id="${CONSOLE_CONFIG_ID}">${scriptSafe(JSON.stringify({ dev: true }))}</script><script type="module" src="${DEV_ENTRY_PATH}"></script></body></html>`
}
