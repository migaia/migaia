/** `partom skill --out <file>`: a Markdown skill describing every catalog command. */
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { toCatalogSchema } from '@migaia/part-contract'
import { commandRoutes, Commands, type ICommandDefinition } from '@migaia/part-contract/commands'
import { ExitCode, flag, type IArgs } from '../args.ts'
import { PartCliErrorCode } from '../error-code.ts'
import { createPartCliError, PartCliText } from '../errors.ts'
import { SkillText } from './text.ts'

/** Fenced JSON block of a schema. */
function jsonBlock(value: unknown): string {
  return ['```json', JSON.stringify(value, null, 2), '```'].join('\n')
}

/** One section of a command. */
function section(definition: ICommandDefinition): string {
  /** Exits of the command. */
  const routes = commandRoutes(definition)
  /** Editor examples on the input schema, when any. */
  const examples = (toCatalogSchema(definition.input) as { 'editor.examples'?: unknown })[
    'editor.examples'
  ]
  return [
    `## ${definition.name}`,
    '',
    `${definition.title}. ${definition.description}`,
    '',
    `- ${SkillText.kind}: \`${definition.kind}\``,
    `- ${SkillText.level}: \`${definition.level}\``,
    `- ${SkillText.exit}: ${definition.cliOnly === true ? SkillText.cliOnly : routes.map((route) => `\`${route}\``).join(', ')}`,
    `- ${SkillText.requires}: \`${JSON.stringify(definition.requires)}\``,
    `- ${SkillText.agent}: ${definition.agent ? SkillText.yes : SkillText.no}`,
    '',
    `### ${SkillText.input}`,
    '',
    jsonBlock(toCatalogSchema(definition.input)),
    '',
    `### ${SkillText.output}`,
    '',
    jsonBlock(toCatalogSchema(definition.output)),
    ...(examples === undefined ? [] : ['', `### ${SkillText.examples}`, '', jsonBlock(examples)]),
    ''
  ].join('\n')
}

/**
 * Markdown text of the skill: the exit usage, then one section per command in name order. The
 * command table is a fixed compile-time set, so sorting it is within the linear bound; equal
 * contract versions give byte-identical text. Pure: no network, no new dependency.
 */
export function skillText(): string {
  /** Definitions in name order (fixed set from the contract). */
  const definitions = (Object.values(Commands) as ICommandDefinition[]).toSorted((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0
  )
  return [SkillText.header, ...definitions.map(section)].join('\n')
}

/** Runs `partom skill --out <file>`; a missing `--out` is USAGE_INVALID. */
export function skillCommand(args: IArgs): number {
  /** Output path. */
  const out = flag(args, '--out')
  if (out === undefined || out === '')
    throw createPartCliError(PartCliErrorCode.usageInvalid, PartCliText.usage)
  writeFileSync(resolve(out), skillText())
  console.log(JSON.stringify({ out, commands: Object.keys(Commands).length }))
  return ExitCode.ok
}
