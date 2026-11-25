/** Command list, rule list, preview address and audit commands. */
import { AuditCredential } from '../platform/audit.ts'
import { defineCommand } from './schema.ts'
import {
  AUDIT_RECORD,
  CATALOG_ENTRY,
  EMPTY,
  ENV,
  GRANT_SCOPE,
  ID,
  nullable,
  obj,
  oneOfValues,
  RULE_SETTING,
  str,
  TEXT,
  values
} from './shapes.ts'

/** Listing commands placed between the organisation rows. */
export const listCommands = {
  'commands.list': defineCommand({
    name: 'commands.list',
    kind: 'read',
    level: 'service',
    everyLevel: true,
    title: 'Callable commands',
    description: 'Lists the catalog entries the caller may call at this exit and scope.',
    input: obj({ scope: GRANT_SCOPE }),
    output: obj({ commands: { type: 'array', items: CATALOG_ENTRY } }, ['commands']),
    requires: { kind: 'authenticated' },
    agent: true
  }),
  'rules.list': defineCommand({
    name: 'rules.list',
    kind: 'read',
    level: 'workspace',
    title: 'Rules',
    description:
      'Lists built-in rules with default severity, adjustability and the workspace override.',
    input: EMPTY,
    output: obj({ rules: { type: 'array', items: RULE_SETTING } }, ['rules']),
    requires: { kind: 'workspace', access: 'read' },
    agent: true
  })
} as const

/** Preview and audit commands closing the table. */
export const otherCommands = {
  'preview.url': defineCommand({
    name: 'preview.url',
    kind: 'read',
    level: 'project',
    title: 'Preview address',
    description: 'Returns the registered preview address of an environment, or null.',
    input: obj({ env: ENV }),
    output: obj({ url: nullable(TEXT) }, ['url']),
    requires: { kind: 'project', access: 'read' },
    agent: true
  }),
  'audit.list': defineCommand({
    name: 'audit.list',
    kind: 'read',
    level: 'workspace',
    title: 'Audit log',
    description:
      'Lists audit records of the workspace filtered by project, principal, source, credential, command or time.',
    input: obj({
      project: ID,
      principal: str(),
      source: values(['human', 'agent', 'generator']),
      credential: oneOfValues(AuditCredential),
      command: str(200),
      from: str(64),
      to: str(64)
    }),
    output: AUDIT_RECORD,
    requires: { kind: 'workspace', access: 'admin' },
    agent: true,
    paged: true
  })
} as const
