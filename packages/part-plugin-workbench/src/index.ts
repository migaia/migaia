/**
 * Public entry of `@migaia/part-plugin-workbench`: configurable material-management console plugin
 * (`workbenchPlugin`), pure React workbench components, session/command runtime, and error
 * identity.
 */
export {
  workbenchCodegenPlugin as workbenchPlugin,
  workbenchCodegenPlugin,
  type IWorkbenchCodegenPluginOptions as IWorkbenchPluginOptions,
  type IWorkbenchCodegenPluginOptions
} from './codegen.ts'
export {
  ERROR_SOURCE,
  initialWorkbenchSession,
  PartWorkbenchErrorCode,
  runWorkbenchCommand,
  WorkbenchAuditTable,
  WorkbenchCommandBar,
  WorkbenchLibraryBrowser,
  WorkbenchMemberList,
  WorkbenchReleasePipeline,
  type IPartWorkbenchErrorCode,
  type IWorkbenchAttrs,
  type IWorkbenchAuditEntry,
  type IWorkbenchAuditTableProps,
  type IWorkbenchBaseProps,
  type IWorkbenchChangeRoleEvent,
  type IWorkbenchCodedError,
  type IWorkbenchCommandBarProps,
  type IWorkbenchCommandInput,
  type IWorkbenchCommandItem,
  type IWorkbenchCommandResponse,
  type IWorkbenchCreateMaterialEvent,
  type IWorkbenchInspectEntryEvent,
  type IWorkbenchInviteMemberEvent,
  type IWorkbenchLibraryBrowserProps,
  type IWorkbenchLibraryItem,
  type IWorkbenchLoadMoreEvent,
  type IWorkbenchMaterialItem,
  type IWorkbenchMemberItem,
  type IWorkbenchMemberListProps,
  type IWorkbenchReleaseActionEvent,
  type IWorkbenchReleaseChannel,
  type IWorkbenchReleasePipelineProps,
  type IWorkbenchRemoveMemberEvent,
  type IWorkbenchRunCommandEvent,
  type IWorkbenchSelectLibraryEvent,
  type IWorkbenchSelectMaterialEvent,
  type IWorkbenchSessionState,
  type IWorkbenchSwitchScopeEvent
} from './runtime-entry.ts'
