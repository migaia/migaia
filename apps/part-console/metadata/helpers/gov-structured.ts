/** Pure helper building structured per-kind editor tables & Ship diff/upgrade summaries. */
import { defineHelper } from '@migaia/part-host'
import type { ITianshuTableColumn } from '@migaia/part-plugin-shadcn'
import { bumpSemver } from './action-utils.ts'
import { tConsole } from '../messages/console.ts'

type ICol = ITianshuTableColumn<Record<string, unknown>>

/** Builds structured editor tables (theme/messages/errors/contract) and Ship diff + upgrade offer. */
export function buildGovStructuredModel(
  kind: string,
  activeName: string,
  prevVersion: string,
  bump: string,
  channel: string,
  changelog: string,
  locale: string
) {
  const nextVer = bumpSemver(prevVersion || '0.1.0', bump)
  const themeColumns: readonly ICol[] = [
    { id: 'token', header: tConsole(locale, 'materials.colToken'), field: 'token', bold: true },
    { id: 'dark', header: tConsole(locale, 'materials.colDark'), field: 'dark' },
    { id: 'light', header: tConsole(locale, 'materials.colLight'), field: 'light' }
  ]
  const themeRows = [
    { id: '--bg', token: '--bg', dark: 'oklch(0.16 0.018 262)', light: 'oklch(0.985 0.004 250)' },
    { id: '--surface', token: '--surface', dark: 'oklch(0.205 0.02 262)', light: '#ffffff' },
    { id: '--text', token: '--text', dark: 'oklch(0.95 0.008 85)', light: 'oklch(0.20 0.02 262)' },
    { id: '--accent', token: '--accent', dark: 'oklch(0.83 0.12 85)', light: 'oklch(0.66 0.13 75)' }
  ]
  const messageColumns: readonly ICol[] = [
    { id: 'key', header: tConsole(locale, 'materials.colKey'), field: 'key', bold: true },
    { id: 'zh', header: tConsole(locale, 'materials.colZh'), field: 'zh' },
    { id: 'en', header: tConsole(locale, 'materials.colEn'), field: 'en' }
  ]
  const errorColumns: readonly ICol[] = [
    { id: 'code', header: tConsole(locale, 'common.id'), field: 'code', bold: true },
    { id: 'status', header: tConsole(locale, 'common.status'), field: 'status', tag: true },
    { id: 'message', header: tConsole(locale, 'common.name'), field: 'message' }
  ]
  const contractColumns: readonly ICol[] = [
    { id: 'field', header: tConsole(locale, 'common.name'), field: 'field', bold: true },
    { id: 'value', header: tConsole(locale, 'common.address'), field: 'value' }
  ]
  const shipDiffPreview = `--- ${activeName || kind}@${prevVersion || '0.1.0'}\n+++ ${activeName || kind}@${nextVer} (${channel})\n${changelog !== '' ? `+ changelog: ${changelog}` : '+ metadata contract updated'}`
  const shipUpgradeSummary = `${prevVersion || '0.1.0'} → ${nextVer} (${channel})`
  return {
    isThemeKind: kind === 'theme',
    isMessagesKind: kind === 'messages',
    isErrorsKind: kind === 'errors',
    isContractKind: kind !== 'theme' && kind !== 'messages' && kind !== 'errors',
    themeColumns,
    themeRows,
    messageColumns,
    errorColumns,
    contractColumns,
    shipDiffPreview,
    shipUpgradeSummary
  }
}

export default defineHelper({})
