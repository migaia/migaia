/**
 * Shell plugin barrel (`plugins/shell/index.ts`, Shell R3, R4, R5, R6): Exports shared
 * `errorOutlet` (`shellErrorOutlet`), `dialogQueue` (`shellDialogQueue`), root providers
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
export { boundaryLayerEmitter, default, type IShellPluginOptions } from './plugin.ts'
