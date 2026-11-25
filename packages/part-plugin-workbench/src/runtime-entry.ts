/**
 * Browser-safe runtime entry of `@migaia/part-plugin-workbench`: reusable workbench parts, session
 * state, command transport, and error identity.
 */
export { ERROR_SOURCE, PartWorkbenchErrorCode, type IPartWorkbenchErrorCode } from './error-code.ts'
export {
  WorkbenchAuditTable,
  type IWorkbenchAuditEntry,
  type IWorkbenchAuditTableProps
} from './parts/audit-table/index.tsx'
export {
  WorkbenchCommandBar,
  type IWorkbenchCommandBarProps,
  type IWorkbenchCommandItem
} from './parts/command-bar/index.tsx'
export {
  WorkbenchLibraryBrowser,
  type IWorkbenchLibraryBrowserProps,
  type IWorkbenchMaterialItem
} from './parts/library-browser/index.tsx'
export {
  WorkbenchMemberList,
  type IWorkbenchMemberItem,
  type IWorkbenchMemberListProps
} from './parts/member-list/index.tsx'
export {
  WorkbenchReleasePipeline,
  type IWorkbenchReleaseChannel,
  type IWorkbenchReleasePipelineProps
} from './parts/release-pipeline/index.tsx'
export {
  initialWorkbenchSession,
  runWorkbenchCommand,
  type IWorkbenchCodedError,
  type IWorkbenchCommandInput,
  type IWorkbenchCommandResponse,
  type IWorkbenchSessionState
} from './runtime.ts'
