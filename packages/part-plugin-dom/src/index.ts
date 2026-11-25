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
  type IDownloadResult,
  type ILastDownloadRecord
} from './download.ts'
export {
  attachLeavePrompt,
  copyClipboard,
  EnvRuntime,
  envRuntime,
  readClipboard,
  scrollWindow,
  setPageTitle,
  useEnv,
  useLeavePrompt,
  watchMediaQuery,
  type IEnvSnapshot,
  type IMediaQueryDetail,
  type IScrollWindowOptions,
  type IViewportSize
} from './env.ts'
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
  debounce,
  keyFilter,
  once,
  prevent,
  selfOnly,
  stop,
  throttle,
  type IHandler
} from './modifiers.ts'
export {
  ObserverPool,
  observerPool,
  type IObserverOptions,
  type IObserverSource
} from './observer.ts'
export {
  registerTransitionRunner,
  runTransitionWork,
  waitSchedule,
  type IScheduleMode,
  type ISchedulePriority,
  type IScheduleSpec
} from './schedule.ts'
export {
  DEFAULT_THEME_STYLE_ID,
  themeFeature,
  ThemeRuntime,
  useTheme,
  type IThemeDefinition
} from './theme.ts'
