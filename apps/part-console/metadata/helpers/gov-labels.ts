/** Static message-key lookup helpers for governance scopes and 19 asset kinds. */
import { defineHelper } from '@migaia/part-host'
import { tConsole } from '../messages/console.ts'

/** Message key union accepted by `tConsole`. */
type IConsoleKey = Parameters<typeof tConsole>[1]

/** Static map from governance scope id to its `console` message key. */
const GOV_SCOPE_KEYS: Readonly<Record<string, IConsoleKey>> = {
  org: 'gov.scopeShort.org',
  workspace: 'gov.scopeShort.workspace',
  project: 'gov.scopeShort.project'
}

/** Static map from all 21 governed `AssetKind` ids to their `console` message keys. */
const GOV_KIND_KEYS: Readonly<Record<string, IConsoleKey>> = {
  preset: 'gov.kind.preset',
  theme: 'gov.kind.theme',
  style: 'gov.kind.style',
  rules: 'gov.kind.rules',
  asset: 'gov.kind.asset',
  model: 'gov.kind.model',
  store: 'gov.kind.store',
  derive: 'gov.kind.derive',
  context: 'gov.kind.context',
  resource: 'gov.kind.resource',
  effect: 'gov.kind.effect',
  hook: 'gov.kind.hook',
  helper: 'gov.kind.helper',
  part: 'gov.kind.part',
  layout: 'gov.kind.layout',
  fragment: 'gov.kind.fragment',
  page: 'gov.kind.page',
  errors: 'gov.kind.errors',
  messages: 'gov.kind.messages',
  plugin: 'gov.kind.plugin',
  policy: 'gov.kind.policy'
}

/** Names of the finer items the project map shows besides governed kinds. */
const MAP_ITEM_KIND_KEYS: Readonly<Record<string, IConsoleKey>> = {
  slot: 'map.kind.slot',
  node: 'map.kind.node',
  'resource-op': 'map.kind.resource-op',
  'error-code': 'map.kind.error-code'
}

/** Static map from release channel id (the delivery environment names) to its message key. */
const CHANNEL_KEYS: Readonly<Record<string, IConsoleKey>> = {
  dev: 'builds.envDev',
  staging: 'builds.envStaging',
  prod: 'builds.envProd'
}

/** Returns the localized name of a release channel (`dev` | `staging` | `prod`). */
export function channelLabel(locale: string, channel: string): string {
  const key = CHANNEL_KEYS[channel]
  return key !== undefined ? tConsole(locale, key) : channel
}

/** Channel name in parentheses as the UI language writes it after a version: `（生产）` or ` (Prod)`. */
export function channelSuffix(locale: string, channel: string): string {
  return locale === 'zh'
    ? `（${channelLabel(locale, channel)}）`
    : ` (${channelLabel(locale, channel)})`
}

/** Returns the localized short label for a governance scope (`org` | `workspace` | `project`). */
export function govScopeLabel(locale: string, scope: string): string {
  const key = GOV_SCOPE_KEYS[scope]
  return key !== undefined ? tConsole(locale, key) : scope
}

/** Returns the localized label of a governed `AssetKind` or of a finer project map item. */
export function govKindLabel(locale: string, kind: string): string {
  const key = GOV_KIND_KEYS[kind] ?? MAP_ITEM_KIND_KEYS[kind]
  return key !== undefined ? tConsole(locale, key) : kind
}

export default defineHelper({})
