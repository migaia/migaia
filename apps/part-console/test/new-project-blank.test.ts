/**
 * A new project starts empty unless its author picks a starter: the wizard opens on the blank
 * preset and lists it first. The project map's filter rail holds only controls that change the
 * map.
 */
import { describe, expect, it } from 'vitest'
import newProject from '../metadata/models/new-project.ts'
import { computeWorkspaceWizardView } from '../metadata/derives/workspace-wizard-view.ts'
import { scaffoldPayload } from '../metadata/helpers/scaffold-payload.ts'
import { readComposed } from './composed-metadata.ts'

describe('new project default', () => {
  it('is the blank preset, listed first', () => {
    const { fields } = newProject as unknown as {
      readonly fields: Readonly<Record<string, { readonly default?: unknown }>>
    }
    expect(fields.newProjectPreset?.default).toBe('blank')
    const view = computeWorkspaceWizardView({ session: {}, ui: {}, catalog: {} })
    expect(view.presetCards[0]?.id).toBe('blank')
    expect(scaffoldPayload({}, {}, false).presetId).toBe('blank')
  })
})

describe('project map filter rail', () => {
  it('has no view switch and no depth select, which changed nothing there', () => {
    const page = readComposed(
      new URL('../metadata/pages/workspaces-projects.json', import.meta.url)
    )
    expect(page).not.toContain('"project-map-view-mode"')
    expect(page).not.toContain('"project-map-depth-control"')
    // The inspector of a selected node keeps the depth select, where it works.
    expect(page).toContain('"project-graph-inspector-depth"')
  })
})
