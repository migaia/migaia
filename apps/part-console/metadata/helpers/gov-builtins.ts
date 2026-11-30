/** Built-in baseline org & workspace records for three-tier governance. */
import { defineHelper, type IScopedAssetRecord } from '@migaia/part-host'
import { tConsole } from '../messages/console.ts'

/** Returns built-in organization-level baseline records. */
export function builtinOrgRecords(locale: string): IScopedAssetRecord[] {
  return [
    {
      id: 'tianshu-default',
      kind: 'theme',
      name: tConsole(locale, 'gov.builtin.theme'),
      version: '1.0.0',
      digest: 'sha256:org-theme-tianshu'
    },
    {
      id: 'org-security-overrides',
      kind: 'policy',
      name: tConsole(locale, 'gov.builtin.policy'),
      version: '1.0.0',
      digest: 'sha256:org-policy-sec'
    },
    {
      id: 'core-errors',
      kind: 'errors',
      name: tConsole(locale, 'gov.builtin.errors'),
      version: '1.0.0',
      digest: 'sha256:org-errors'
    },
    {
      id: 'core-messages',
      kind: 'messages',
      name: tConsole(locale, 'gov.builtin.messages'),
      version: '1.0.0',
      digest: 'sha256:org-messages'
    }
  ]
}

/** Returns built-in workspace-level baseline records. */
export function builtinWorkspaceRecords(locale: string): IScopedAssetRecord[] {
  return [
    {
      id: 'workspace-shell',
      kind: 'layout',
      name: tConsole(locale, 'gov.builtin.layout'),
      version: '1.0.0',
      digest: 'sha256:ws-shell'
    },
    {
      id: 'workspace-context',
      kind: 'context',
      name: tConsole(locale, 'gov.builtin.context'),
      version: '1.0.0',
      digest: 'sha256:ws-ctx'
    },
    {
      id: 'shadcn-kit',
      kind: 'plugin',
      name: '@migaia/part-plugin-shadcn',
      version: '1.0.0',
      digest: 'sha256:ws-shadcn'
    }
  ]
}

export default defineHelper({})
