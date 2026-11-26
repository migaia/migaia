/**
 * Declared helper unit (`defineHelper`): maps registered catalog and console error codes to
 * localized Chinese / English user messages, falling back to a localized message carrying the
 * error code so raw English server strings never leak into the UI.
 */
import { defineHelper } from '@migaia/part-host'

/** Structured error shape returned by catalog or console relay responses. */
export type ICatalogErrorEnvelope = {
  readonly ok?: boolean
  readonly status?: number
  readonly error?: { readonly code?: string; readonly message?: string }
  readonly code?: string
}

/** Localized error copy by registered error code. */
const ERROR_CODE_MESSAGES: Readonly<
  Record<string, { readonly zh: string; readonly en: string }>
> = {
  AUTH_INVALID_CREDENTIALS: {
    zh: '邮箱或密码不正确，请检查后重试。',
    en: 'The email or password is incorrect. Please check and try again.'
  },
  INVALID_CREDENTIALS: {
    zh: '邮箱或密码不正确，请检查后重试。',
    en: 'The email or password is incorrect. Please check and try again.'
  },
  AUTH_ACCOUNT_LOCKED: {
    zh: '账号因多次失败已暂时锁定，请稍后再试。',
    en: 'This account is temporarily locked after repeated attempts. Please try again later.'
  },
  AUTH_FORBIDDEN: {
    zh: '当前账号无权执行此操作（只读或权限不足）。',
    en: 'You do not have permission to perform this action.'
  },
  FORBIDDEN: {
    zh: '当前账号无权执行此操作（只读或权限不足）。',
    en: 'You do not have permission to perform this action.'
  },
  AUTH_UNAUTHORIZED: {
    zh: '会话已过期或未登录，请重新登录。',
    en: 'Your session has expired. Please sign in again.'
  },
  AUTH_SESSION_EXPIRED: {
    zh: '会话已过期，请重新登录。',
    en: 'Your session has expired. Please sign in again.'
  },
  AUTH_EMAIL_TAKEN: {
    zh: '该邮箱已被注册，请直接登录或更换邮箱。',
    en: 'That email address is already registered. Sign in or use another email.'
  },
  AUTH_TOKEN_INVALID: {
    zh: '令牌无效或已过期，请重新获取。',
    en: 'That token is invalid or has expired. Please request a new one.'
  },
  AUTH_WEAK_PASSWORD: {
    zh: '密码强度不足，请至少输入 8 位字符。',
    en: 'Password is too weak. Please enter at least 8 characters.'
  },
  ORG_WORKSPACE_EXISTS: {
    zh: '工作空间标识已存在，请换一个名称或修改标识。',
    en: 'A workspace with that identifier already exists. Choose another name or slug.'
  },
  ORG_PROJECT_EXISTS: {
    zh: '项目标识已被当前工作空间使用，请换一个名称或修改标识。',
    en: 'A project with that identifier already exists in this workspace. Choose another name or slug.'
  },
  ORG_SLUG_TAKEN: {
    zh: '该标识已被使用，请更换一个标识。',
    en: 'That identifier is already taken. Please choose another.'
  },
  ORG_NOT_FOUND: {
    zh: '未找到目标租户、工作空间或项目。',
    en: 'The requested tenant, workspace, or project was not found.'
  },
  SCOPE_NOT_FOUND: {
    zh: '目标空间不存在或当前账号无权访问。',
    en: 'That resource does not exist or is not accessible to your account.'
  },
  BUILD_FAILED: {
    zh: '构建未能完成，请检查构建日志或稍后重试。',
    en: 'The build could not be completed. Check the build logs or try again.'
  },
  CONSOLE_UPSTREAM_UNAVAILABLE: {
    zh: '目录服务暂不可用，请确认服务已启动后重试。',
    en: 'The catalog service is currently unavailable. Please try again shortly.'
  },
  NETWORK_ERROR: {
    zh: '网络连接失败，请检查服务状态后重试。',
    en: 'Network request failed. Check your connection and try again.'
  },
  HTTP_401: {
    zh: '请先登录账号后再执行此操作。',
    en: 'Please sign in before performing this action.'
  },
  HTTP_403: {
    zh: '当前账号无权执行此操作（只读或权限不足）。',
    en: 'You do not have permission to perform this action.'
  },
  HTTP_404: {
    zh: '未找到请求的资源。',
    en: 'The requested resource was not found.'
  },
  HTTP_409: {
    zh: '存在同名冲突，请更换标识后重试。',
    en: 'A conflicting item already exists. Please use a different identifier.'
  },
  HTTP_429: {
    zh: '请求过于频繁，请稍后再试。',
    en: 'Too many requests. Please wait a moment and try again.'
  },
  HTTP_500: {
    zh: '服务处理请求时出错，请稍后重试。',
    en: 'The server encountered an error. Please try again.'
  },
  HTTP_502: {
    zh: '目录服务暂不可用，请稍后重试。',
    en: 'The catalog service is temporarily unavailable. Please try again.'
  }
}

/**
 * Returns a localized server error message when `res` failed, or `undefined` when `res` succeeded.
 * Never returns raw unlocalized server error prose.
 */
export function localizeCatalogError(
  res: ICatalogErrorEnvelope | undefined,
  locale: string
): string | undefined {
  /** Active language bucket. */
  const isEn = locale.startsWith('en')
  if (res === undefined) {
    return isEn
      ? 'Request failed. Check your connection and try again.'
      : '请求失败，请检查网络连接后重试。'
  }
  if (res.ok !== false && res.error === undefined) return undefined
  /** Normalized upper-case error code. */
  const rawCode = String(res.error?.code ?? res.code ?? (res.status ? `HTTP_${res.status}` : ''))
    .trim()
    .toUpperCase()
  const mapped = ERROR_CODE_MESSAGES[rawCode]
  if (mapped !== undefined) return isEn ? mapped.en : mapped.zh
  /** Secondary match by HTTP status when a specific code is unregistered. */
  const statusCode = res.status ? `HTTP_${res.status}` : ''
  const statusMapped = ERROR_CODE_MESSAGES[statusCode]
  if (statusMapped !== undefined) return isEn ? statusMapped.en : statusMapped.zh
  /** Localized generic fallback carrying the registered code. */
  const displayCode = rawCode !== '' ? rawCode : 'UNKNOWN_ERROR'
  return isEn
    ? `Request failed (code: ${displayCode}).`
    : `操作失败（错误码：${displayCode}）。`
}

export default defineHelper({})
