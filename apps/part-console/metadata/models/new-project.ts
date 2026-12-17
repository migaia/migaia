import { defineModel } from '@migaia/part-host'

/**
 * Values of the new-project wizard, validated by the form engine step by step. Messages and labels
 * are message keys, so they show in the page language. The new workspace's name and identifier are
 * a branch of `newProjectWorkspace`: the form checks them only when that field picks a new
 * workspace.
 */
export default defineModel({
  fields: {
    newProjectTitle: {
      type: 'string',
      label: 'console:project.nameLabel',
      default: '',
      required: true,
      message: 'console:project.nameRequired'
    },
    newProjectId: {
      type: 'string',
      label: 'console:project.slugLabel',
      default: '',
      required: true,
      pattern: '^[a-z0-9][a-z0-9-]*$'
    },
    newProjectScope: { type: 'string', label: 'console:project.scopeLabel', default: '' },
    newProjectWorkspace: {
      type: 'string',
      label: 'console:project.workspaceLabel',
      default: '',
      required: true
    },
    newProjectWorkspaceTitle: {
      type: 'string',
      label: 'console:project.newWorkspaceNameLabel',
      default: '',
      required: true,
      message: 'console:workspace.nameRequired'
    },
    newProjectWorkspaceId: {
      type: 'string',
      label: 'console:project.newWorkspaceSlugLabel',
      default: '',
      required: true,
      pattern: '^[a-z0-9][a-z0-9-]*$'
    },
    newProjectPreset: {
      type: 'string',
      label: 'console:project.presetLabel',
      default: 'nova-zinc'
    },
    newProjectPackageManager: {
      type: 'enum',
      label: 'console:project.packageManagerLabel',
      default: 'pnpm',
      required: true,
      options: ['pnpm', 'npm', 'bun', 'aube']
    },
    newProjectLint: { type: 'boolean', label: 'console:project.toolsLabel', default: true },
    newProjectFormat: { type: 'boolean', label: 'console:project.toolsLabel', default: true },
    newProjectAliasPattern: {
      type: 'string',
      label: 'console:project.aliasPatternLabel',
      default: '',
      pattern: '^\\S+$',
      message: 'console:project.aliasPatternInvalid'
    },
    newProjectAliasTarget: {
      type: 'string',
      label: 'console:project.aliasTargetLabel',
      default: '',
      pattern: '^\\./(?!.*\\.\\.)\\S*$',
      message: 'console:project.aliasTargetInvalid'
    },
    newProjectThemeMode: {
      type: 'string',
      label: 'console:project.themeModeLabel',
      default: 'hybrid'
    },
    newProjectEntryCss: {
      type: 'string',
      label: 'console:project.entryCssLabel',
      default: 'root.css'
    },
    newProjectRepoUrl: { type: 'string', label: 'console:project.repoLabel', default: '' },
    newProjectCustomScript: {
      type: 'string',
      label: 'console:project.customScriptLabel',
      default: ''
    }
  }
})
