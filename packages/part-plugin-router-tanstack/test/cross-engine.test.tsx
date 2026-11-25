/**
 * Cross-engine equivalence tests proving zero visual or behavioral diff between:
 *
 * 1. TanStack Router + TanStack `routeContext`
 * 2. TanStack Router + React Context
 * 3. React Router v8 + React Context
 */
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import {
  RouterLink as SharedRouterLink,
  RouterOutlet as SharedRouterOutlet,
  useRouteContext as useSharedRouteContext,
  useRouteParams as useSharedRouteParams,
  useRouterLocation as useSharedRouterLocation,
  type IAppRouterProps,
  type IRouteRecord
} from '@migaia/part-plugin-router/runtime'
import {
  AppRouter as TanstackAppRouter,
  navigate as tanstackNavigate,
  registerDynamicRoute as tanstackRegisterRoute
} from '../src/runtime.tsx'

/** Runtime exports expected from the sibling React Router adapter. */
type IRouterRuntimeModule = {
  readonly AppRouter: React.ComponentType<IAppRouterProps>
  readonly navigate: (to: string) => Promise<boolean>
  readonly registerDynamicRoute: (route: IRouteRecord) => void
}

/** Loads the sibling React Router runtime module without crossing TypeScript package `rootDir`. */
async function loadReactRouterRuntime(): Promise<IRouterRuntimeModule> {
  /** Computed URL resolved by Vite in Chromium without tripping TS6059. */
  const peerUrl = new URL('../../part-plugin-router-react-router/src/runtime.tsx', import.meta.url)
    .href
  return (await import(/* @vite-ignore */ peerUrl)) as IRouterRuntimeModule
}

/** Active React roots cleaned up after each case. */
const activeRoots: Root[] = []
/** Active host containers cleaned up after each case. */
const activeHosts: HTMLDivElement[] = []

/** Waits for router navigation and React commits. */
async function flushDom(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 40))
}

/** Shared Home page component (100% engine-agnostic). */
function SharedHome() {
  /** Propagated context. */
  const ctx = useSharedRouteContext()
  /** Current location. */
  const loc = useSharedRouterLocation()
  return (
    <section data-view="home">
      <h1>{String(ctx.workspaceTitle ?? '')}</h1>
      <p data-loc="pathname">{loc.pathname}</p>
      <SharedRouterLink to="/t/org-a/w/ws-1/p/proj-9" label="Enter Project" />
    </section>
  )
}

/** Shared Layout shell component (100% engine-agnostic). */
function SharedLayout() {
  /** Propagated context. */
  const ctx = useSharedRouteContext()
  return (
    <div data-layout="shell" data-role-ctx={String(ctx.role ?? '')}>
      <nav>Header</nav>
      <SharedRouterOutlet />
    </div>
  )
}

/** Shared Dynamic Project detail page (100% engine-agnostic). */
function SharedProject() {
  /** Matched dynamic route parameters. */
  const params = useSharedRouteParams()
  /** Propagated context. */
  const ctx = useSharedRouteContext()
  return (
    <main data-view="project">
      <span data-param="tenant">{params.tenant}</span>
      <span data-param="workspace">{params.workspace}</span>
      <span data-param="project">{params.project}</span>
      <span data-ctx="title">{String(ctx.workspaceTitle ?? '')}</span>
    </main>
  )
}

/** Shared Login page rendered after guard redirect. */
function SharedLogin() {
  return <div data-view="login">Login Gate</div>
}

/** Shared dynamically added page displaying both route param and live context. */
function SharedExtra() {
  /** Matched dynamic params. */
  const params = useSharedRouteParams()
  /** Propagated context (verifies live context updates on dynamic routes). */
  const ctx = useSharedRouteContext()
  return (
    <div data-view="extra">
      Extra:{params.id}:{String(ctx.workspaceTitle ?? '')}
    </div>
  )
}

/** Builds a fresh route table exercising relative nested child routes + parent/child guards. */
function buildRoutes(): readonly IRouteRecord[] {
  return [
    { id: 'home', path: '/', component: SharedHome },
    {
      id: 'shell',
      path: '/t/:tenant/w/:workspace',
      component: SharedLayout,
      guard: ({ params }) => (params.tenant === 'blocked-tenant' ? '/login' : true)
    },
    {
      id: 'project',
      path: '/p/:project',
      parent: 'shell',
      component: SharedProject,
      guard: ({ params }) => (params.project === 'forbidden' ? false : true)
    },
    {
      id: 'blocked',
      path: '/blocked',
      component: SharedExtra,
      guard: () => false
    },
    {
      id: 'protected',
      path: '/protected',
      component: SharedExtra,
      guard: ({ context }) => (context.role === 'admin' ? true : '/login')
    },
    { id: 'login', path: '/login', component: SharedLogin }
  ]
}

/** Runs the full navigation, guard, dynamic route, and live context-update scenario on one engine. */
async function runEngineScenario(spec: {
  readonly RouterComponent: React.ComponentType<IAppRouterProps>
  readonly navigateFn: (to: string) => Promise<boolean>
  readonly registerFn: (route: IRouteRecord) => void
  readonly contextEngine: 'react' | 'tanstack'
}): Promise<{
  readonly initialHtml: string
  readonly afterLinkHtml: string
  readonly childGuardBlocked: boolean
  readonly afterChildBlockedHtml: string
  readonly afterParentRedirectHtml: string
  readonly blockedResult: boolean
  readonly afterBlockedHtml: string
  readonly afterRedirectHtml: string
  readonly afterDynamicHtml: string
  readonly afterContextUpdateHtml: string
}> {
  /** Isolated container element. */
  const container = document.createElement('div')
  document.body.appendChild(container)
  activeHosts.push(container)
  /** React root for this engine run. */
  const root = createRoot(container)
  activeRoots.push(root)

  /** Stable route table passed to AppRouter. */
  const routes = buildRoutes()
  const RouterComponent = spec.RouterComponent
  root.render(
    <RouterComponent
      mode="memory"
      initialPath="/"
      routes={routes}
      contextEngine={spec.contextEngine}
      context={{ workspaceTitle: 'Migai Cloud', role: 'viewer' }}
    />
  )
  await flushDom()
  /** Initial rendered HTML snapshot. */
  const initialHtml = container.innerHTML

  /** Navigate via RouterLink click into nested relative child route `/t/org-a/w/ws-1/p/proj-9`. */
  const anchor = container.querySelector('a') as HTMLAnchorElement
  anchor.click()
  await flushDom()
  /** HTML snapshot after navigating into nested dynamic route. */
  const afterLinkHtml = container.innerHTML

  /** Child guard on relative nested route returns false and preserves current view. */
  const childGuardBlocked = await spec.navigateFn('/t/org-a/w/ws-1/p/forbidden')
  await flushDom()
  /** HTML snapshot after child guard rejection. */
  const afterChildBlockedHtml = container.innerHTML

  /** Parent guard on relative nested route redirects to /login. */
  await spec.navigateFn('/t/blocked-tenant/w/ws-1/p/proj-9')
  await flushDom()
  /** HTML snapshot after parent guard redirect. */
  const afterParentRedirectHtml = container.innerHTML

  /** Attempt top-level blocked navigation. */
  const blockedResult = await spec.navigateFn('/blocked')
  await flushDom()
  /** HTML snapshot after blocked navigation. */
  const afterBlockedHtml = container.innerHTML

  /** Attempt guarded redirect navigation. */
  await spec.navigateFn('/protected')
  await flushDom()
  /** HTML snapshot after guard redirect. */
  const afterRedirectHtml = container.innerHTML

  /** Register dynamic route at runtime and navigate to it. */
  spec.registerFn({
    id: 'extra',
    path: '/extra/:id',
    component: SharedExtra,
    dynamic: true
  })
  await spec.navigateFn('/extra/42')
  await flushDom()
  /** HTML snapshot after dynamic route navigation. */
  const afterDynamicHtml = container.innerHTML

  /** Re-render with updated `context` and verify dynamic route survives + context updates live. */
  root.render(
    <RouterComponent
      mode="memory"
      initialPath="/"
      routes={routes}
      contextEngine={spec.contextEngine}
      context={{ workspaceTitle: 'Migai Updated', role: 'admin' }}
    />
  )
  await flushDom()
  /** HTML snapshot after live context update on the dynamic route. */
  const afterContextUpdateHtml = container.innerHTML

  root.unmount()
  container.remove()
  return {
    initialHtml,
    afterLinkHtml,
    childGuardBlocked,
    afterChildBlockedHtml,
    afterParentRedirectHtml,
    blockedResult,
    afterBlockedHtml,
    afterRedirectHtml,
    afterDynamicHtml,
    afterContextUpdateHtml
  }
}

afterEach(() => {
  while (activeRoots.length > 0) activeRoots.pop()?.unmount()
  while (activeHosts.length > 0) activeHosts.pop()?.remove()
})

describe('Router + Context cross-engine equivalence', () => {
  it('renders byte-identical DOM and navigation behavior across TanStack (tanstack/react ctx) and React Router', async () => {
    /** Run 1: TanStack Router + TanStack routeContext. */
    const tsTanstackCtx = await runEngineScenario({
      RouterComponent: TanstackAppRouter,
      navigateFn: tanstackNavigate,
      registerFn: tanstackRegisterRoute,
      contextEngine: 'tanstack'
    })

    /** Run 2: TanStack Router + React Context. */
    const tsReactCtx = await runEngineScenario({
      RouterComponent: TanstackAppRouter,
      navigateFn: tanstackNavigate,
      registerFn: tanstackRegisterRoute,
      contextEngine: 'react'
    })

    /** Run 3: React Router v8 + React Context. */
    const rrMod = await loadReactRouterRuntime()
    const rrReactCtx = await runEngineScenario({
      RouterComponent: rrMod.AppRouter,
      navigateFn: rrMod.navigate,
      registerFn: rrMod.registerDynamicRoute,
      contextEngine: 'react'
    })

    expect(tsTanstackCtx).toEqual(tsReactCtx)
    expect(tsTanstackCtx).toEqual(rrReactCtx)
    expect(tsTanstackCtx.childGuardBlocked).toBe(false)
    expect(tsTanstackCtx.afterParentRedirectHtml).toContain('Login Gate')
    expect(tsTanstackCtx.blockedResult).toBe(false)
    expect(tsTanstackCtx.afterLinkHtml).toContain('org-a')
    expect(tsTanstackCtx.afterLinkHtml).toContain('ws-1')
    expect(tsTanstackCtx.afterLinkHtml).toContain('proj-9')
    expect(tsTanstackCtx.afterRedirectHtml).toContain('Login Gate')
    expect(tsTanstackCtx.afterDynamicHtml).toContain('Extra:42:Migai Cloud')
    expect(tsTanstackCtx.afterContextUpdateHtml).toContain('Extra:42:Migai Updated')
  })
})
