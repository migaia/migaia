import { defineModel } from '@migaia/part-host'

/**
 * Root settings of a new monorepo workspace: the package manager, code tools and repository every
 * package in it shares. The fields carry the project wizard's names because both dialogs render the
 * same toolchain and repository fragments, which bind these fields by name.
 */
export default defineModel({
  fields: {
    newProjectPackageManager: {
      type: 'enum',
      label: 'console:project.packageManagerLabel',
      default: 'pnpm',
      required: true,
      options: ['pnpm', 'npm', 'bun', 'aube']
    },
    newProjectLint: { type: 'boolean', label: 'console:project.toolsLabel', default: true },
    newProjectFormat: { type: 'boolean', label: 'console:project.toolsLabel', default: true },
    /** Whether a bun root type checks with `bun check`; only offered when bun is chosen. */
    newProjectBunCheck: { type: 'boolean', label: 'console:project.toolsLabel', default: true },
    newProjectRepoUrl: { type: 'string', label: 'console:project.repoLabel', default: '' }
  }
})
