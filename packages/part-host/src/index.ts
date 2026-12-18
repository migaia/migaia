/**
 * Tianshu codegen host barrel (`@migaia/part-host`): Exports unit `defineXXX` contracts, static
 * scanner, relationship graph, contract checkers, deterministic edit commands, config rewrite,
 * plugin extension registry, fragments, and codegen orchestrator.
 */
export * from './address.ts'
export * from './boot-resolve.ts'
export * from './check.ts'
export {
  checkDirectoryLocaleTernaries,
  MAX_HELPER_CODE_LINES,
  MAX_PART_CODE_LINES,
  MAX_PART_JSX_ELEMENTS,
  MAX_TREE_NODES,
  MAX_UNIT_CODE_LINES
} from './check-metadata-discipline.ts'
export * from './compile-tailwind.ts'
export * from './config-rewrite.ts'
export * from './contract-schema.ts'
export * from './define.ts'
export * from './edit-commands.ts'
export * from './editor-target.ts'
export * from './edit-fragments.ts'
export * from './edit-page.ts'
export * from './edit-slots.ts'
export * from './edit-unit-source.ts'
export * from './edit-units.ts'
export * from './starter-config.ts'
export * from './style-units.ts'
export * from './rules-units.ts'
export {
  openLayoutTreePage,
  UNIT_KIND_TO_FOLDER,
  writeLayoutTreeRoot,
  type ILayoutTreeTarget
} from './unit-files.ts'
export * from './error-code.ts'
export * from './find.ts'
export * from './fragments.ts'
export * from './generate.ts'
export * from './graph.ts'
export { STANDARD_DOM_EVENTS } from './graph-types.ts'
export * from './integrations.ts'
export * from './loc.ts'
export * from './messages.ts'
export * from './metadata-taxonomy.ts'
export * from './node-layout.ts'
export * from './node-styles.ts'
export * from './overlay-part.ts'
export * from './page-tree.ts'
export {
  agentEventKind,
  agentEventsOf,
  type IAgentEventEntry,
  type IAgentEventKind
} from './page-agent.ts'
export {
  currentHookMajorOf,
  currentMajorOf,
  hookMigrationProblem,
  materialMajors,
  partMigrationProblem,
  type IMaterialMajor
} from './part-migrate.ts'
export { flowStatus, type IFlowMissingFeature, type IFlowStatus } from './part-flow.ts'
export {
  migrateProject,
  type IMigratedPage,
  type IMigrateResult,
  type IMigrationFailure
} from './part-migrate-run.ts'
export * from './plugin-registry.ts'
export * from './prod-build.ts'
export { ejectProject, type IEjectOptions, type IEjectResult } from './eject.ts'
export {
  loadPluginModuleNative,
  readProjectConfig,
  type IPluginModuleLoader
} from './scan-plugins.ts'
export * from './project-http.ts'
export * from './project-router.ts'
export * from './scan.ts'
export * from './static-read.ts'
export * from './step-catalog.ts'
export * from './binding-sources.ts'
export { bindingSourceUnits, projectUnitTypes } from './unit-types.ts'
export * from './type-shape.ts'
export { hostErrorText, PROJECT_CONFIG_FILE } from './text.ts'
export { generateProjectTypes, unitContextType } from './types-gen.ts'
export {
  readUnitSource,
  unitSourceAnswer,
  unitSourceUrl,
  vscodeFileUrl,
  type IUnitSourceAnswer,
  type IUnitSourceRead
} from './unit-source.ts'
export {
  ASSET_DOMAINS,
  ASSET_KIND_DOMAIN,
  AssetDomain,
  AssetKind,
  AssetScope,
  listAssetKindsByDomain,
  resolveScopedAssets,
  type IAssetVersionLock,
  type IResolveScopedAssetsInput,
  type IResolvedAssetEntry,
  type IScopedAssetRecord
} from './scoped-assets.ts'
export {
  deriveProjectPackageManifest,
  deriveThemeCssEntries,
  ProjectPackageKind,
  ThemeStrategyMode,
  type IDerivedPackageManifest,
  type IDeriveProjectPackageInput,
  type IDeriveThemeCssInput,
  type IPackageRepositorySpec,
  type IRiskOverrideRule,
  type IThemeStrategy
} from './preset-manifest.ts'
export {
  THEME_SAMPLE_PATH,
  themeSampleNodes,
  themeSampleSource,
  type IThemeSampleNode
} from './theme-sample.ts'
export { buildDefineTemplate, type IExtractedDefineMetadata } from './define-extract.ts'
export {
  extractDefineMetadataWithOxc as extractDefineMetadata,
  extractDefineMetadataWithOxc
} from './static-read.ts'
export {
  feedCursor,
  MAX_PROBLEMS,
  problemOf,
  SequencedFeed,
  viewingOf,
  type IAgentMapViewing,
  type IFeedPage,
  type IPreviewProblemReport
} from './presence.ts'
