/**
 * Red-phase tests for `@migaia/part-plugin-router`: pattern matching, built-in `AppRouter`, dynamic
 * `:param` routes, nested outlets, route guards, runtime dynamic route registration, context
 * propagation, and codegen plugin manifest/unit definitions.
 */
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import {
  AppRouter,
  matchRoutePattern,
  navigate,
  registerDynamicRoute,
  RouterLink,
  RouterOutlet,
  toReactRouterPath,
  toTanstackPath,
  useRouteContext,
  useRouteParams,
  useRouterLocation,
  type IRouteRecord
} from '../src/runtime.tsx'

/** Active React root cleaned up after each browser case. */
let activeRoot: Root | undefined
/** Active mount container cleaned up after each browser case. */
let activeHost: HTMLDivElement | undefined

/** Mounts a React node into an isolated DOM container and waits for flush. */
async function mountNode(node: React.ReactNode): Promise<HTMLDivElement> {
  activeHost = document.createElement('div')
  document.body.appendChild(activeHost)
  activeRoot = createRoot(activeHost)
  activeRoot.render(node)
  await flushDom()
  return activeHost
}

/** Waits a short tick for React 19 concurrent renders and history updates to commit. */
async function flushDom(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 25))
}

/** Home page component showing context and a link to a dynamic project route. */
function HomePage() {
  /** Propagated route context. */
  const ctx = useRouteContext()
  /** Active location snapshot. */
  const loc = useRouterLocation()
  return (
    <section data-page="home">
      <h1 data-role="title">Home:{String(ctx.org ?? '')}</h1>
      <span data-role="path">{loc.pathname}</span>
      <RouterLink to="/t/acme/w/core/p/alpha" label="Open Project" />
    </section>
  )
}

/** Workspace layout component wrapping child routes with `RouterOutlet`. */
function WorkspaceLayout() {
  /** Propagated route context. */
  const ctx = useRouteContext()
  return (
    <div data-layout="workspace" data-theme={String(ctx.theme ?? '')}>
      <header data-role="layout-header">Workspace Shell</header>
      <main data-role="layout-body">
        <RouterOutlet />
      </main>
    </div>
  )
}

/** Dynamic project page reading `:tenant`, `:workspace`, `:project` params and context. */
function ProjectPage() {
  /** Matched dynamic params. */
  const params = useRouteParams()
  /** Propagated route context. */
  const ctx = useRouteContext()
  return (
    <article data-page="project">
      <span data-role="tenant">{params.tenant}</span>
      <span data-role="workspace">{params.workspace}</span>
      <span data-role="project">{params.project}</span>
      <span data-role="org">{String(ctx.org ?? '')}</span>
    </article>
  )
}

/** Guarded admin page. */
function AdminPage() {
  return <div data-page="admin">Secret Admin</div>
}

/** Login redirect target page. */
function LoginPage() {
  return <div data-page="login">Sign In Required</div>
}

/** Dynamically registered plugin page. */
function DynamicPluginPage() {
  /** Matched dynamic params. */
  const params = useRouteParams()
  return <div data-page="dynamic-plugin">Plugin:{params.slug}</div>
}

afterEach(() => {
  activeRoot?.unmount()
  activeRoot = undefined
  activeHost?.remove()
  activeHost = undefined
})

describe('@migaia/part-plugin-router pattern utilities', () => {
  it('matches static and dynamic :param/$param routes in O(n)', () => {
    /** Multi-param match result. */
    const res = matchRoutePattern(
      '/t/:tenant/w/:workspace/p/:project',
      '/t/acme/w/platform/p/my%20app'
    )
    expect(res.matched).toBe(true)
    expect(res.params).toEqual({ tenant: 'acme', workspace: 'platform', project: 'my app' })

    /** TanStack syntax match result. */
    const tsRes = matchRoutePattern('/t/$tenant/p/$project', '/t/org1/p/proj2')
    expect(tsRes.matched).toBe(true)
    expect(tsRes.params).toEqual({ tenant: 'org1', project: 'proj2' })

    /** Non-matching path result. */
    const miss = matchRoutePattern('/t/:tenant/w/:workspace', '/t/acme')
    expect(miss.matched).toBe(false)
    expect(miss.params).toEqual({})
  })

  it('converts paths cleanly between TanStack and React Router syntax', () => {
    expect(toTanstackPath('/t/:tenant/w/:workspace/p/:project')).toBe(
      '/t/$tenant/w/$workspace/p/$project'
    )
    expect(toReactRouterPath('/t/$tenant/w/$workspace/p/$project')).toBe(
      '/t/:tenant/w/:workspace/p/:project'
    )
  })
})

describe('@migaia/part-plugin-router built-in AppRouter runtime', () => {
  it('renders dynamic params, nested outlets, context, navigation, guards, and dynamic registration', async () => {
    /** Initial route table. */
    const routes: readonly IRouteRecord[] = [
      { id: 'home', path: '/', component: HomePage },
      { id: 'shell', path: '/t/:tenant/w/:workspace', component: WorkspaceLayout },
      {
        id: 'project',
        path: '/t/:tenant/w/:workspace/p/:project',
        parent: 'shell',
        component: ProjectPage
      },
      {
        id: 'blocked',
        path: '/blocked',
        component: AdminPage,
        guard: () => false
      },
      {
        id: 'admin',
        path: '/admin',
        component: AdminPage,
        guard: ({ context }) => (context.role === 'admin' ? true : '/login')
      },
      { id: 'login', path: '/login', component: LoginPage }
    ]

    /** Mounted container element. */
    const host = await mountNode(
      <AppRouter
        mode="memory"
        initialPath="/"
        routes={routes}
        context={{ org: 'migai', theme: 'slate', role: 'guest' }}
      />
    )

    expect(host.querySelector('[data-role="title"]')?.textContent).toBe('Home:migai')
    expect(host.querySelector('[data-role="path"]')?.textContent).toBe('/')

    /** Click RouterLink to navigate to nested dynamic route. */
    const link = host.querySelector('a') as HTMLAnchorElement
    link.click()
    await flushDom()

    expect(host.querySelector('[data-layout="workspace"]')?.getAttribute('data-theme')).toBe(
      'slate'
    )
    expect(host.querySelector('[data-role="tenant"]')?.textContent).toBe('acme')
    expect(host.querySelector('[data-role="workspace"]')?.textContent).toBe('core')
    expect(host.querySelector('[data-role="project"]')?.textContent).toBe('alpha')
    expect(host.querySelector('[data-role="org"]')?.textContent).toBe('migai')

    /** Guard returning false cancels navigation and keeps current DOM. */
    const blockedOk = await navigate('/blocked')
    await flushDom()
    expect(blockedOk).toBe(false)
    expect(host.querySelector('[data-page="project"]')).not.toBeNull()

    /** Guard returning redirect path redirects to /login. */
    const adminOk = await navigate('/admin')
    await flushDom()
    expect(adminOk).toBe(true)
    expect(host.querySelector('[data-page="login"]')?.textContent).toBe('Sign In Required')

    /** Runtime dynamic route registration resolves newly registered path. */
    registerDynamicRoute({
      id: 'plugin-view',
      path: '/plugins/:slug',
      component: DynamicPluginPage,
      dynamic: true
    })
    await navigate('/plugins/charts')
    await flushDom()
    expect(host.querySelector('[data-page="dynamic-plugin"]')?.textContent).toBe('Plugin:charts')
  })

  it('matches nested relative child routes and enforces both parent and child guards', async () => {
    /**
     * Route table where child uses relative path `/p/:project` under parent
     * `/t/:tenant/w/:workspace`.
     */
    const routes: readonly IRouteRecord[] = [
      { id: 'home', path: '/', component: HomePage },
      {
        id: 'shell',
        path: '/t/:tenant/w/:workspace',
        component: WorkspaceLayout,
        guard: ({ params }) => (params.tenant === 'blocked-org' ? '/login' : true)
      },
      {
        id: 'rel-project',
        path: '/p/:project',
        parent: 'shell',
        component: ProjectPage,
        guard: ({ params }) => (params.project === 'forbidden' ? false : true)
      },
      { id: 'login', path: '/login', component: LoginPage }
    ]

    /** Mounted Builtin router. */
    const host = await mountNode(
      <AppRouter
        mode="memory"
        initialPath="/"
        routes={routes}
        context={{ org: 'migai', theme: 'dark' }}
      />
    )

    /** Allowed relative nested route renders parent layout + child params. */
    const ok = await navigate('/t/acme/w/ws1/p/app1')
    await flushDom()
    expect(ok).toBe(true)
    expect(host.querySelector('[data-role="tenant"]')?.textContent).toBe('acme')
    expect(host.querySelector('[data-role="workspace"]')?.textContent).toBe('ws1')
    expect(host.querySelector('[data-role="project"]')?.textContent).toBe('app1')

    /** Child guard blocks navigation and preserves current view. */
    const blockedChild = await navigate('/t/acme/w/ws1/p/forbidden')
    await flushDom()
    expect(blockedChild).toBe(false)
    expect(host.querySelector('[data-role="project"]')?.textContent).toBe('app1')

    /** Parent guard redirects relative nested route to /login. */
    const redirectedParent = await navigate('/t/blocked-org/w/ws1/p/app1')
    await flushDom()
    expect(redirectedParent).toBe(true)
    expect(host.querySelector('[data-page="login"]')?.textContent).toBe('Sign In Required')
  })
})
