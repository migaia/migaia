/**
 * Shell runtime barrel (`framework/shell/`): Owner of `I18nRuntime`, `Intl` formatters, locale
 * detection, and shell error codes.
 */
export {
  ERROR_EVENT_RATE,
  ErrorOrigin,
  ErrorOutlet,
  type IAppErrorEvent,
  type IAppErrorSubscriber,
  type IErrorOutletConfig,
  type IErrorReportContext,
  type IErrorSummary,
  type IOnErrorCallback
} from '../errors.ts'
export {
  createShellError,
  ERROR_SOURCE,
  reportShellError,
  SHELL_ERROR_SOURCE,
  ShellErrorCode
} from './error-code.ts'
export { I18nRuntime, type II18nCatalogs, type II18nLazyLoader, type II18nOptions } from './i18n.ts'
export {
  baseLocaleTag,
  detectLocale,
  formatCurrency,
  formatDate,
  formatNumber,
  readPersistedLocale,
  writePersistedLocale
} from './intl.ts'
export {
  observeAppErrors,
  openAppDialog,
  registerDialogSink,
  registerErrorSink,
  reportAppError,
  type IAppDialogRequest,
  type IAppDialogSink,
  type IAppErrorSink,
  type IErrorLocalizer
} from './sinks.ts'
