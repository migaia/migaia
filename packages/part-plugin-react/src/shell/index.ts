/**
 * Shell plugin barrel (`plugins/shell/index.ts`): Exports shared `errorOutlet`
 * (`shellErrorOutlet`), `dialogQueue` (`shellDialogQueue`), root providers
 * (`ShellErrorOutletProvider`, `ShellDialogHostProvider`), `ShellErrorBoundary`, and shell error
 * codes.
 */
export {
  createShellError,
  reportShellError,
  SHELL_ERROR_SOURCE,
  ShellErrorCode
} from '@migaia/part-runtime/shell'
export {
  dialogQueue,
  DialogQueue,
  shellDialogQueue,
  type IDialogItem,
  type IDialogQueueSnapshot,
  type IDialogSpec
} from './dialog-queue.ts'
export {
  ShellDialogHostProvider,
  type IShellDialogHostProviderProps,
  type IShellDialogStyle
} from './dialog-host-provider.tsx'
export {
  DevProblemReporter,
  PreviewProblemKind,
  PreviewProblemReporter,
  type IDevProblemReporterProps,
  type IPreviewProblem,
  type IPreviewProblemReporterOptions
} from './dev-problem-reporter.tsx'
export { ShellErrorBoundary, type IShellErrorBoundaryProps } from './error-boundary.tsx'
export {
  classifyErrorSeverity,
  errorOutlet,
  ErrorOutletController,
  ErrorSeverity,
  shellErrorOutlet,
  type IErrorOutletEntry,
  type IErrorOutletOptions,
  type IErrorOutletSnapshot
} from './error-outlet.ts'
export {
  ShellErrorOutletProvider,
  type IShellErrorOutletProviderProps,
  type IShellErrorVariant
} from './error-outlet-provider.tsx'
