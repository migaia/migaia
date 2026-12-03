/**
 * The project parts of the console and of the orders example are escape leaves under `partom check
 * --strict`, like the plugin parts: they declare why metadata cannot express them and break none of
 * the escape-leaf rules.
 */
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkEscapeLeaves, scanProject, type IFinding } from '@migaia/part-host'

/** Repository root. */
const REPO_ROOT = join(import.meta.dirname, '../../..')

describe('project parts as escape leaves', () => {
  it.each(['apps/part-console/metadata', 'examples/orders-app'])(
    '%s project parts report no escape-leaf finding',
    async (rel) => {
      /** Scanned project. */
      const project = await scanProject(join(REPO_ROOT, rel))
      /** Escape-leaf findings of the whole project. */
      const findings: IFinding[] = []
      checkEscapeLeaves(project, findings)
      expect(
        findings
          .filter((finding) => /^(part|fragment):[^:]+$/.test(finding.address ?? ''))
          .map((finding) => finding.message)
      ).toEqual([])
    }
  )
})
