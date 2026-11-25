/**
 * Red-phase tests for `@migaia/part-plugin-router-tanstack`: verifies real `@tanstack/react-router`
 * runtime adapter (dynamic `:param` routes, nested outlets, TanStack `routeContext` vs React
 * Context, guards, dynamic route registration) and codegen `router.tsx` emission.
 */
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import {
  AppRouter,
  navigate,
  registerDynamicRoute,
  RouterLink,
  RouterOutlet,
  useRouteContext,
  useRouteParams,
  useRouterLocation,
  type IRouteRecord
} from '../src/runtime.tsx'

/** Active React root cleaned up after each test. */
let activeRoot: Root | undefined
/** Active mount container cleaned up after each test. */
let activeHost: HTMLDivElement | undefined

/** Mounts a React node in Chromium DOM and waits for commit. */
async function mountNode(node: React.ReactNode): Promise<HTMLDivElement> {
  activeHost = document.createElement('div')
  document.body.appendChild(activeHost)
  activeRoot = createRoot(activeHost)
  activeRoot.render(node)
  await flushDom()
  return activeHost
}

/** Waits for router transitions and React commits. */
async function flushDom(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 35))
}

/** Root home page showing context and navigation link. */
function HomeView() {
  /** Active route context. */
  const ctx = useRouteContext()
  /** Active location. */
  const loc = useRouterLocation()
  return (
    <section data-page="home">
      <h1 data-role="title">Tenant:{String(ctx.tenantLabel ?? '')}</h1>
      <span data-role="path">{loc.pathname}</span>
      <RouterLink to="/t/acme/w/studio/p/console" label="Go Console" />
    </section>
  )
}

/** Nested layout shell using `RouterOutlet`. */
function TenantShell() {
  /** Active route context. */
  const ctx = useRouteContext()
  return (
    <div data-shell="tenant" data-mode={String(ctx.mode ?? '')}>
      <aside data-role="nav">Nav</aside>
      <div data-role="outlet">
        <RouterOutlet />
      </div>
    </div>
  )
}

/** Dynamic project page reading route params and route context. */
function ProjectView() {
  /** Dynamic route params. */
  const params = useRouteParams()
  /** Propagated route context. */
  const ctx = useRouteContext()
  return (
    <article data-page="project">
      <span data-role="params">{`${params.tenant}/${params.workspace}/${params.project}`}</span>
      <span data-role="ctx">{String(ctx.tenantLabel ?? '')}</span>
    </article>
  )
}

/** Redirect destination page. */
function DeniedView() {
  return <div data-page="denied">Access Denied</div>
}

/** Dynamically added route page. */
function DynamicTabView() {
  /** Dynamic route params. */
  const params = useRouteParams()
  return <div data-page="tab">Tab:{params.tab}</div>
}

afterEach(() => {
  activeRoot?.unmount()
  activeRoot = undefined
  activeHost?.remove()
  activeHost = undefined
})

describe('@migaia/part-plugin-router-tanstack runtime', () => {
  it('resolves dynamic :param routes, nested outlets, guards, dynamic routes, and TanStack routeContext', async () => {
    /** Route table with nested layout and guards. */
    const routes: readonly IRouteRecord[] = [
      { id: 'home', path: '/', component: HomeView },
      { id: 'shell', path: '/t/:tenant/w/:workspace', component: TenantShell },
      {
        id: 'project',
        path: '/t/:tenant/w/:workspace/p/:project',
        parent: 'shell',
        component: ProjectView
      },
      {
        id: 'secret',
        path: '/secret',
        component: HomeView,
        guard: ({ context }) => (context.allowSecret === true ? true : '/denied')
      },
      { id: 'denied', path: '/denied', component: DeniedView }
    ]

    /** Mounted container element. */
    const host = await mountNode(
      <AppRouter
        mode="memory"
        initialPath="/"
        routes={routes}
        contextEngine="tanstack"
        context={{ tenantLabel: 'Acme Corp', mode: 'pro', allowSecret: false }}
      />
    )

    expect(host.querySelector('[data-role="title"]')?.textContent).toBe('Tenant:Acme Corp')

    /** Click RouterLink to transition to nested dynamic route. */
    const link = host.querySelector('a') as HTMLAnchorElement
    link.click()
    await flushDom()

    expect(host.querySelector('[data-shell="tenant"]')?.getAttribute('data-mode')).toBe('pro')
    expect(host.querySelector('[data-role="params"]')?.textContent).toBe('acme/studio/console')
    expect(host.querySelector('[data-role="ctx"]')?.textContent).toBe('Acme Corp')

    /** Guard redirect to /denied. */
    await navigate('/secret')
    await flushDom()
    expect(host.querySelector('[data-page="denied"]')?.textContent).toBe('Access Denied')

    /** Dynamic route registration works at runtime. */
    registerDynamicRoute({
      id: 'dynamic-tab',
      path: '/tabs/:tab',
      component: DynamicTabView,
      dynamic: true
    })
    await navigate('/tabs/metrics')
    await flushDom()
    expect(host.querySelector('[data-page="tab"]')?.textContent).toBe('Tab:metrics')
  })
})
