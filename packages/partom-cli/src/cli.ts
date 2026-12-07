#!/usr/bin/env bun
import { ExitCode, PARTOM_VERSION, failureExit, parseArgs } from './args.ts'
import {
  buildCommand,
  checkCommand,
  codegenCommand,
  devCommand,
  editCommand,
  extractCommand,
  graphCommand,
  initCommand,
  mcpCommand,
  presetCommand,
  skillGenCommand,
  typesCommand,
  usageCommand
} from './codegen/command.ts'
import {
  demoCommand,
  seedDemoCatalog,
  type ISeedDemoOptions,
  type ISeedDemoResult
} from './demo/seed.ts'
import { PartCliErrorCode } from './error-code.ts'
import { createPartCliError, PartCliText } from './errors.ts'
import { importCommand } from './import/command.ts'
import { flowsCommand } from './codegen/flows.ts'
import { ejectCommand } from './codegen/eject.ts'
import { migrateCommand } from './codegen/migrate.ts'
import {
  doctorCommand,
  promoteCommand,
  publishCommand,
  pullCommand,
  pushCommand,
  rollbackCommand
} from './sync/command.ts'
import { linkCommand, statusCommand } from './sync/workspace-config.ts'

export { seedDemoCatalog, type ISeedDemoOptions, type ISeedDemoResult }
export type {
  IAgentChannel,
  IDevServerFocusResponse,
  IMcpActivityReport,
  IPreviewProblemsPage
} from './agent-report.ts'
export {
  handleMcpJsonRpcRequest,
  MCP_READ_TOOLS,
  MCP_WRITE_TOOLS,
  type IMcpJsonRpcRequest,
  type IMcpJsonRpcResponse,
  type IMcpServeOptions
} from './mcp.ts'
export { MCP_LOCAL_TOOLS } from './mcp-tools.ts'

/**
 * Dispatches `partom` CLI commands (`generate`, `codegen`, `check`, `migrate`, `eject`, `flows`,
 * `graph`, `usage`, `edit`, `extract`, `mcp`, `skill`, `init`, `preset`, `doctor`, `pull`, `push`,
 * `publish`, `promote`, `rollback`, `import`).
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
    if (command === 'generate' || command === 'codegen') return await codegenCommand(args)
    if (command === 'dev') return await devCommand(args)
    if (command === 'build') return await buildCommand(args)
    if (command === 'types') return await typesCommand(args)
    if (command === 'check') return await checkCommand(args)
    if (command === 'migrate') return await migrateCommand(args)
    if (command === 'eject') return await ejectCommand(args)
    if (command === 'flows') return await flowsCommand(args)
    if (command === 'graph') return await graphCommand(args)
    if (command === 'usage') return await usageCommand(args)
    if (command === 'edit') return await editCommand(args)
    if (command === 'extract') return extractCommand(args)
    if (command === 'mcp') return await mcpCommand(args)
    if (command === 'skill') return await skillGenCommand(args)
    if (command === 'init') return initCommand(args)
    if (command === 'preset') return presetCommand(args)
    if (command === 'doctor') return await doctorCommand(args)
    if (command === 'link') return await linkCommand(args)
    if (command === 'status') return await statusCommand(args)
    if (command === 'pull') return await pullCommand(args)
    if (command === 'push') return await pushCommand(args)
    if (command === 'publish') return await publishCommand(args)
    if (command === 'promote') return await promoteCommand(args)
    if (command === 'rollback') return await rollbackCommand(args)
    if (command === 'demo') return await demoCommand(args)
    if (command === 'import') return importCommand(args)
    throw createPartCliError(PartCliErrorCode.usageInvalid, PartCliText.usage)
  } catch (error) {
    return failureExit(error)
  }
}

if (import.meta.main) process.exit(await main(process.argv.slice(2)))
