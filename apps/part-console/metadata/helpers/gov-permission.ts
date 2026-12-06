/** Who may change Material Center assets of the open tenant. */
import { defineHelper } from '@migaia/part-host'

/**
 * Whether the member's role in the open tenant lets it change materials (not Demo, viewer or
 * member).
 */
export function canWriteTenant(s: Record<string, unknown>, c: Record<string, unknown>): boolean {
  /** Identity answer as the catalog store holds it. */
  const rootMe = c.me as
    | ({ readonly output?: Record<string, unknown> } & Record<string, unknown>)
    | undefined
  /** Tenants of the member. */
  const tenants = (rootMe?.output?.tenants ?? rootMe?.tenants ?? []) as readonly Record<
    string,
    unknown
  >[]
  /** Open tenant id. */
  const tid = String(s.activeTenant ?? '')
  /** Membership in the open tenant. */
  const mt = tenants.find((t) => t.id === tid)
  return !(mt?.name === 'Demo' || tid === 'demo' || mt?.role === 'viewer' || mt?.role === 'member')
}

export default defineHelper({})
