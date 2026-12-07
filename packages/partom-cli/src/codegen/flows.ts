/**
 * `partom flows [--project <dir>]`: prints every flow of the project with whether it is enabled and
 * which step needs which Feature no plugin provides. A disabled flow is a state, so the command
 * exits 0 either way.
 */
import { flowStatus, scanProject, type IFlowMissingFeature } from '@migaia/part-host'
import { ExitCode, type IArgs } from '../args.ts'
import { resolveTargetRoot } from './command.ts'

/** One printed flow. */
type IFlowLine = {
  readonly id: string
  readonly enabled: boolean
  readonly missing: readonly IFlowMissingFeature[]
}

/** Runs `partom flows`; returns the process exit code. */
export async function flowsCommand(args: IArgs): Promise<number> {
  /** Scanned project. */
  const project = await scanProject(resolveTargetRoot(args))
  /** Flows in scan order. */
  const flows: IFlowLine[] = []
  for (const unit of project.units.values()) {
    if (unit.kind !== 'flow') continue
    /** Status of the flow. */
    const status = flowStatus(project, unit)
    flows.push({ id: unit.id, enabled: status.enabled, missing: status.missing })
  }
  console.log(JSON.stringify({ ok: true, flows }, null, 2))
  return ExitCode.ok
}
