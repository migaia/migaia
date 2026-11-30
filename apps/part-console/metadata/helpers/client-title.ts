/** Pure route-coordinate & localized `document.title` resolver for the Console client. */
import { defineHelper } from '@migaia/part-host'

/** Extracts tenant/workspace/project route coordinates from `window.location.pathname`. */
export function parseConsoleRoute(pathname: string) {
  const m = /^\/t\/([^/]+)(?:\/w\/([^/]+)(?:\/p\/([^/]+))?)?/.exec(pathname)
  return {
    tenant: m?.[1] ? decodeURIComponent(m[1]) : '',
    workspace: m?.[2] ? decodeURIComponent(m[2]) : '',
    project: m?.[3] ? decodeURIComponent(m[3]) : ''
  }
}

/** Returns true when `pathname` is a recognized Console route (not 404). */
function isKnownConsoleRoute(pathname: string): boolean {
  if (
    pathname === '/' ||
    pathname === '/login' ||
    pathname === '/signup' ||
    pathname === '/forgot-reset' ||
    pathname === '/select-tenant' ||
    pathname === '/me' ||
    pathname === '/dev/gallery' ||
    pathname.startsWith('/invite')
  ) {
    return true
  }
  return (
    /^\/t\/[^/]+(?:\/(?:governance|members|presets|audit|settings))?$/.test(pathname) ||
    /^\/t\/[^/]+\/w\/[^/]+(?:\/p\/[^/]+(?:\/(?:materials|builds|history|data|assets))?)?$/.test(pathname)
  )
}

/** Resolves a human-readable tab subject from `catalog` state and active route pathname. */
export function resolveConsoleDocumentTitle(
  pathname: string,
  catalog: Record<string, unknown>,
  locale: 'zh' | 'en'
): string {
  const isEn = locale === 'en'
  const brand = isEn ? 'Tianshu' : '天枢'
  const isNotFoundDom =
    typeof globalThis.document === 'object' &&
    globalThis.document.querySelector('[data-testid="console-not-found"]') !== null
  if (isNotFoundDom || !isKnownConsoleRoute(pathname)) {
    return `${isEn ? 'Page not found' : '页面未找到'} · ${brand}`
  }
  const coords = parseConsoleRoute(pathname)
  let subject = ''
  if (pathname.endsWith('/materials') || pathname.endsWith('/governance')) subject = isEn ? 'Material Center' : '物料中心'
  else if (pathname.endsWith('/builds')) subject = isEn ? 'Builds' : '构建'
  else if (pathname.endsWith('/history')) subject = isEn ? 'History' : '历史版本'
  else if (pathname.endsWith('/data')) subject = isEn ? 'Data' : '数据'
  else if (pathname.endsWith('/assets')) subject = isEn ? 'Assets' : '资源'
  else if (pathname.endsWith('/audit')) subject = isEn ? 'Audit Log' : '审计日志'
  else if (pathname.endsWith('/members')) subject = isEn ? 'Members & Tokens' : '成员与令牌'
  else if (pathname.endsWith('/presets')) subject = isEn ? 'Presets' : '预设'
  else if (pathname.endsWith('/settings')) subject = isEn ? 'Organization Settings' : '组织设置'
  else if (pathname === '/login') subject = isEn ? 'Sign in' : '登录'
  else if (pathname === '/signup') subject = isEn ? 'Create account' : '注册'
  else if (pathname === '/forgot-reset') subject = isEn ? 'Reset password' : '找回密码'
  else if (pathname === '/select-tenant') subject = isEn ? 'Select organization' : '选择组织'
  else if (pathname === '/me') subject = isEn ? 'Profile' : '个人中心'
  else if (pathname === '/dev/gallery') subject = isEn ? 'Component Gallery' : '组件画廊'
  else if (pathname.startsWith('/invite')) subject = isEn ? 'Accept invitation' : '接受邀请'
  else if (coords.project !== '') {
    const projs = Array.isArray(catalog.projects) ? (catalog.projects as readonly Record<string, unknown>[]) : []
    const found = projs.find((p) => p.id === coords.project)
    subject = typeof found?.title === 'string' && found.title.trim() !== '' ? found.title.trim() : coords.project
  } else if (coords.workspace !== '') {
    const ws = Array.isArray(catalog.workspaces) ? (catalog.workspaces as readonly Record<string, unknown>[]) : []
    const found = ws.find((w) => w.id === coords.workspace)
    subject = typeof found?.title === 'string' && found.title.trim() !== '' ? found.title.trim() : coords.workspace
  } else if (coords.tenant !== '') {
    const me = catalog.me as ({ readonly output?: Record<string, unknown> } & Record<string, unknown>) | undefined
    const tenants = (me?.output?.tenants ?? me?.tenants ?? []) as readonly Record<string, unknown>[]
    const found = tenants.find((t) => t.id === coords.tenant)
    subject = typeof found?.name === 'string' && found.name.trim() !== '' ? found.name.trim() : isEn ? 'Organization' : '组织概览'
  }
  return subject !== '' ? `${subject} · ${brand}` : brand
}

export default defineHelper({})
