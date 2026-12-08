/** Tokens of the links the service mails, read from the console route. */
import { defineHelper } from '@migaia/part-host'

/** Session field a mailed link fills, and the page that takes it. */
export type ILinkToken = { readonly field: 'resetToken' | 'inviteToken'; readonly token: string }

/**
 * Token of a link the service mails: `/reset/<token>` (password reset) or `/invite/<token>`
 * (organization invitation). Undefined for any other path or an empty token.
 */
export function linkTokenOf(path: string): ILinkToken | undefined {
  /** Link kind and token. */
  const match = /^\/(reset|invite)\/([^/]+)\/?$/.exec(path)
  if (match === null) return undefined
  return {
    field: match[1] === 'reset' ? 'resetToken' : 'inviteToken',
    token: decodeURIComponent(match[2] as string)
  }
}

/** Page that takes a password reset token. */
export const RESET_PAGE = '/forgot-reset'

export default defineHelper({})
