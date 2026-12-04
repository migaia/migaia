/** Project message catalogs used to resolve `{ $t }` titles of graph nodes. */
import { defineHelper, type IPartMessageCatalogs } from '@migaia/part-host'
import type { IState } from '../types.ts'

/** Collects flattened locale message catalogs from project `messages` units for `{ $t }` titles. */
export function buildMessageCatalogs(state: IState): IPartMessageCatalogs {
  const zh: Record<string, string> = {}
  const en: Record<string, string> = {}
  for (const unit of state.units) {
    if (unit.kind !== 'messages' || !unit.config) continue
    const localesMap = (unit.config.locales ?? unit.config.messages ?? unit.config) as Readonly<
      Record<string, Readonly<Record<string, unknown>> | undefined>
    >
    for (const [k, v] of Object.entries(localesMap.zh ?? {})) {
      if (typeof v === 'string' && v.trim() !== '') {
        zh[k] = v.trim()
        zh[`${unit.id}:${k}`] = v.trim()
      }
    }
    for (const [k, v] of Object.entries(localesMap.en ?? {})) {
      if (typeof v === 'string' && v.trim() !== '') {
        en[k] = v.trim()
        en[`${unit.id}:${k}`] = v.trim()
      }
    }
  }
  return { zh, en }
}

export default defineHelper({})
