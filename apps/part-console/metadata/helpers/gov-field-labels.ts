/** Names of the config fields a material form shows. */
import { defineHelper } from '@migaia/part-host'
import { tConsole } from '../messages/console.ts'

/** Message key union accepted by `tConsole`. */
type IConsoleKey = Parameters<typeof tConsole>[1]

/** Message key of each known config field. */
const FIELD_KEYS: Readonly<Record<string, IConsoleKey>> = {
  title: 'gov.field.title',
  description: 'gov.field.description',
  name: 'gov.field.name',
  version: 'gov.field.version',
  fields: 'gov.field.fields',
  initial: 'gov.field.initial',
  scope: 'gov.field.scope',
  reads: 'gov.field.reads',
  writes: 'gov.field.writes',
  resources: 'gov.field.resources',
  compute: 'gov.field.compute',
  run: 'gov.field.run',
  operations: 'gov.field.operations',
  component: 'gov.field.component',
  props: 'gov.field.props',
  events: 'gov.field.events',
  order: 'gov.field.order',
  rules: 'gov.field.rules',
  root: 'gov.field.root',
  plugins: 'gov.field.plugins',
  allowedIntegrations: 'gov.field.allowedIntegrations',
  requiredChecks: 'gov.field.requiredChecks',
  requireShipApproval: 'gov.field.requireShipApproval'
}

/** Name of config field `field` in the reader's language; a field without a name shows as written. */
export function govFieldLabel(locale: string, field: string): string {
  return Object.hasOwn(FIELD_KEYS, field) ? tConsole(locale, FIELD_KEYS[field]!) : field
}

export default defineHelper({})
