/**
 * `partom migrate [--project <dir>] [--write]`: rewrites nodes in pages, project fragments and
 * layout trees, and hook entries, written for an older major of their material. Without `--write`
 * it only reports what it would rewrite. When the migrated project fails the contract check it
 * prints `PART_MIGRATION_FAILED` with the failing node addresses, writes nothing and exits with the
 * problems code.
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { HostErrorCode, hostErrorText, migrateProject, scanProject } from '@migaia/part-host'
import { ExitCode, type IArgs } from '../args.ts'
import { resolveTargetRoot } from './command.ts'

/** Runs `partom migrate`; returns the process exit code. */
export async function migrateCommand(args: IArgs): Promise<number> {
  /** Target project directory. */
  const root = resolveTargetRoot(args)
  /** Migration result. */
  const result = migrateProject(await scanProject(root))
  if (!result.ok) {
    console.log(
      JSON.stringify(
        {
          ok: false,
          code: HostErrorCode.PART_MIGRATION_FAILED,
          message: hostErrorText.partMigrationFailed(result.failures.length),
          failures: result.failures
        },
        null,
        2
      )
    )
    return ExitCode.problems
  }
  /** True when the rewritten pages are written to disk. */
  const write = args.flags.has('--write')
  if (write) for (const page of result.pages) writeFileSync(join(root, page.path), page.text)
  /** Rewritten pages without their text. */
  const pages = result.pages.map((page) => ({ path: page.path, nodes: page.nodes }))
  console.log(JSON.stringify({ ok: true, written: write, pages }, null, 2))
  return ExitCode.ok
}
