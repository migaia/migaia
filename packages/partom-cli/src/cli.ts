#!/usr/bin/env bun
import { ExitCode, PARTOM_VERSION, failureExit, parseArgs } from './args.ts'
import { codegenCommand, graphCommand } from './codegen/command.ts'
import { PartCliErrorCode } from './error-code.ts'
import { createPartCliError, PartCliText } from './errors.ts'
import { importCommand } from './import/command.ts'
import { skillCommand } from './skill/command.ts'
import {
  doctorCommand,
  promoteCommand,
  publishCommand,
  pullCommand,
  pushCommand,
  rollbackCommand
} from './sync/command.ts'

/**
 * Dispatches `partom` CLI commands (`graph`, `codegen`, `doctor`, `pull`, `push`, `publish`,
 * `promote`, `rollback`, `import`, `skill`).
 */
export async function main(argv: readonly string[]): Promise<number> {
  /** Parsed CLI arguments. */
  const args = parseArgs(argv)
  try {
    if (args.flags.has('--version')) {
      console.log(PARTOM_VERSION)
      return ExitCode.ok
    }
    /** Subcommand name. */
    const command = args.positional[0]
    if (command === 'graph') return await graphCommand(args)
    if (command === 'codegen') return await codegenCommand(args)
    if (command === 'doctor') return await doctorCommand(args)
    if (command === 'pull') return await pullCommand(args)
    if (command === 'push') return await pushCommand(args)
    if (command === 'publish') return await publishCommand(args)
    if (command === 'promote') return await promoteCommand(args)
    if (command === 'rollback') return await rollbackCommand(args)
    if (command === 'import') return importCommand(args)
    if (command === 'skill') return skillCommand(args)
    throw createPartCliError(PartCliErrorCode.usageInvalid, PartCliText.usage)
  } catch (error) {
    return failureExit(error)
  }
}

if (import.meta.main) process.exit(await main(process.argv.slice(2)))
