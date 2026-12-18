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
    newProjectLinter: {
      type: 'enum',
      label: 'console:tool.lintLabel',
      default: 'oxlint',
      required: true,
      options: ['oxlint', 'none']
    },
    newProjectFormatter: {
      type: 'enum',
      label: 'console:tool.formatLabel',
      default: 'oxfmt',
      required: true,
      options: ['oxfmt', 'bun', 'none']
    },
    newProjectTypeChecker: {
      type: 'enum',
      label: 'console:tool.checkLabel',
      default: 'tsc',
      required: true,
      options: ['tsc', 'bun', 'oxlint']
    },
    newProjectRepoUrl: { type: 'string', label: 'console:project.repoLabel', default: '' }
  }
})
