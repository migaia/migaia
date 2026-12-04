/** Read-only state of the opened project, shared by the toolbar and the unit creator. */
import { defineHelper } from '@migaia/part-host'
import type { IProjectSummary, IState } from '../types.ts'

/**
 * True when the opened project is read-only (for example a Demo tenant viewer): either its loaded
 * state says so, or its summary in the known project list does.
 */
export function isProjectReadOnly(project: {
  readonly projectId: string
  readonly projects: readonly IProjectSummary[]
  readonly state: IState | undefined
}): boolean {
  /** Known projects, from the project list or else the loaded state. */
  const known = project.projects.length > 0 ? project.projects : (project.state?.projects ?? [])
  /** Summary of the opened project. */
  const active = known.find((p) => p.id === project.projectId)
  return Boolean(project.state?.readOnly || active?.readOnly)
}

export default defineHelper({})
