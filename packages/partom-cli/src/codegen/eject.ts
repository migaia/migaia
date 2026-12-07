/**
 * `partom eject [--project <dir>] --out <dir>`: exports the project as a plain React + Vite project
 * through `ejectProject` and prints the output folder, the file count and the dependencies. The
 * output folder must not exist or be empty; failures print the coded error and write nothing.
 */
import { resolve } from 'node:path'
import { ejectProject } from '@migaia/part-host'
import { ExitCode, flag, type IArgs } from '../args.ts'
import { PartCliErrorCode } from '../error-code.ts'
import { createPartCliError, PartCliText } from '../errors.ts'
import { resolveTargetRoot } from './command.ts'

/** Runs `partom eject`; returns the process exit code. */
export async function ejectCommand(args: IArgs): Promise<number> {
  /** Output folder given by `--out`. */
  const out = flag(args, '--out')
  if (out === undefined || out.length === 0)
    throw createPartCliError(PartCliErrorCode.usageInvalid, PartCliText.usage)
  /** Ejected project. */
  const result = await ejectProject({ projectDir: resolveTargetRoot(args), outDir: resolve(out) })
  console.log(
    JSON.stringify(
      {
        ok: true,
        outDir: result.outDir,
        files: result.files.length,
        dependencies: result.dependencies,
        devDependencies: result.devDependencies
      },
      null,
      2
    )
  )
  return ExitCode.ok
}
