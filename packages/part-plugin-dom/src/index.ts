/**
 * Browser runtime barrel (`framework/browser/`): owner of DOM event modifiers, gesture controllers,
 * overlay behavior/focus-trap/layer-stack, theme feature, environment/platform helpers, native
 * scheduling (`waitSchedule`), `ObserverPool`, and optional `xhrHttp` progress transport.
 */
export {
  BehaviorController,
  FocusTrapController,
  LayerStack,
  layerStack,
  type IBehaviorControllerOptions,
  type IBehaviorDismissReason
} from './behavior.ts'
export {
  DownloadFeature,
  downloadFeature,
  type IDownloadOptions,
  type IDownloadProgress,
  type IDownloadResourceContext,
  type IDownloadResult,
  type ILastDownloadRecord
} from './download.ts'
export {
  applyDocumentHead,
  formatDocumentTitle,
  syncDocumentTitle,
  type IDocumentTitleSyncOptions,
  type IRuntimeAttrValue,
  type IRuntimeDocumentSpec,
  type IRuntimeHtmlSpec,
  type IRuntimeLinkSpec,
  type IRuntimeMetaSpec,
  type IRuntimeScriptSpec,
  type IRuntimeTagAttrs,
  type IRuntimeTitleSpec
} from './document-head.ts'
export {
  attachLeavePrompt,
  copyClipboard,
  EnvRuntime,
  envRuntime,
  readClipboard,
  scrollIntoView,
  scrollWindow,
  setPageTitle,
  useEnv,
  useLeavePrompt,
  watchMediaQuery,
  type IEnvSnapshot,
  type IMediaQueryDetail,
  type IScrollIntoViewOptions,
  type IScrollWindowOptions,
  type IViewportSize
} from './env.ts'
export {
  createDomError,
  DOM_ERROR_SOURCE,
  DomErrorCode,
  ERROR_SOURCE,
  type IDomCodedError
} from './error-code.ts'
export {
  DragController,
  exactFilter,
  LongpressController,
  matchesExactModifiers,
  OutsideClickWatcher,
  SwipeController,
  type IGestureKind,
  type IGestureOptions,
  type IGesturePayload,
  type IModifierKey,
  type ISwipeDirection
} from './gestures.ts'
export { xhrHttp } from './http-xhr.ts'
export {
  applyAriaAttributes,
  ariaLayerEmitter,
  deriveBehaviorAria,
  validateNodeAria
} from './layers/aria.ts'
export {
  LAYOUT_REGION_SLOTS,
  layoutLayerEmitter,
  validateLayoutContainer,
  validatePageLayoutRegions
} from './layers/layout.ts'
export {
  isValidStyleHookValue,
  styleLayerEmitter,
  validateNodeStyleHooks,
  type IStyleHookValueType
} from './layers/style.ts'
export {
  debounce,
  keyFilter,
  middleOnly,
  once,
  prevent,
  selfOnly,
  stop,
  throttle,
  type IHandler
} from './modifiers.ts'
export {
  attachNativeErrorCapture,
  markNativeErrorReported,
  NativeErrorCapturer,
  type INativeErrorCaptureOptions
} from './native-errors.ts'
export {
  ObserverPool,
  observerPool,
  type IObserverOptions,
  type IObserverSource
} from './observer.ts'
export {
  applyDocumentLang,
  applyThemeMode,
  bindPresentationSync,
  detectLocalePreference,
  readThemePreference,
  resolveThemeMode,
  saveLocalePreference,
  saveThemePreference,
  type IApplyThemeModeOptions,
  type ILocalePreferenceOptions,
  type IPresentationState,
  type IPresentationSyncOptions,
  type IResolvedTheme,
  type ISaveLocalePreferenceOptions,
  type ISaveThemePreferenceOptions,
  type IThemeMode
} from './presentation.ts'
export {
  focusElement,
  isEditableTarget,
  KeyboardShortcutRegistry,
  matchesShortcut,
  parseShortcutCombo,
  registerKeyboardShortcuts,
  type IParsedShortcut,
  type IShortcutBinding
} from './shortcuts.ts'
export {
  registerTransitionRunner,
  runTransitionWork,
  waitSchedule,
  type IScheduleMode,
  type ISchedulePriority,
  type IScheduleSpec
} from './schedule.ts'
export { domErrorText } from './text.ts'
export {
  DEFAULT_THEME_STYLE_ID,
  themeFeature,
  ThemeRuntime,
  useTheme,
  type IThemeDefinition
} from './theme.ts'
export { computeVirtualWindow, type IVirtualWindow, type IVirtualWindowOptions } from './virtual.ts'
export {
  closeWindow,
  hasUserActivation,
  navigateWindow,
  openWindow,
  windowFeature,
  WindowRegistry,
  type IWindowCloseOptions,
  type IWindowFeatures,
  type IWindowNavigateOptions,
  type IWindowOpenOptions,
  type IWindowOpenResult
} from './windows.ts'
