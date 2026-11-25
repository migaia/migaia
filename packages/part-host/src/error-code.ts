/** Stable error domain owned by this code table; it names the part runtime host. */
export const ERROR_SOURCE = 'part.host'

/** The single declaration site for `part.host` error codes. Code values are public API. */
export const PartHostErrorCode = {
  /**
   * An `id@major` is registered by a second plugin name that does not list it in `override`. The
   * first registration stays. Rename the definition or list it in `override`.
   */
  catalogConflict: 'CATALOG_CONFLICT',
  /** Enhancers on one tag declare `after` edges that form a cycle. Correct the `after` lists. */
  enhancerCycle: 'ENHANCER_CYCLE',
  /**
   * An enhancer modified its frozen input instead of returning a new configuration. The original
   * TypeError is on `cause`; return a new object.
   */
  enhancerMutatedInput: 'ENHANCER_MUTATED_INPUT',
  /**
   * An effect threw or rejected. The original error is on `cause`; later dispatches to the same
   * effect still run. The host has already reported it once.
   */
  effectFailed: 'EFFECT_FAILED',
  /** `mount` was called while no renderer plugin is installed. Install one renderer plugin. */
  rendererMissing: 'RENDERER_MISSING',
  /** A second renderer plugin with another name tried to register. Install one; use `replace`. */
  rendererDuplicate: 'RENDERER_DUPLICATE',
  /** `load`, `patch`, `mount` or `dispatch` was called after `dispose`. Create a new host. */
  hostDisposed: 'HOST_DISPOSED',
  /** `patch` or `mount` named a blueprint id that was never loaded. Load it first. */
  blueprintUnknown: 'BLUEPRINT_UNKNOWN',
  /**
   * `defineModifier` was given `placement: true` without `place`, or `place` with `placement:
   * false`. Provide both together or neither.
   */
  modifierPlacementMismatch: 'MODIFIER_PLACEMENT_MISMATCH',
  /**
   * `query`, `refresh`, `errorOf` or `run` named a resource id that is not in the catalog (never
   * registered, or its plugin was removed or suspended). Install the plugin that provides it.
   * Watches do not throw this; they show an error snapshot with this code instead.
   */
  resourceUnknown: 'RESOURCE_UNKNOWN',
  /** `run` named a command the resource does not declare. Use a command from the resource spec. */
  resourceCommandUnknown: 'RESOURCE_COMMAND_UNKNOWN',
  /** `models.validate` named a model id that is not in the catalog. Register the model first. */
  modelUnknown: 'MODEL_UNKNOWN',
  /**
   * Resource parameters or command arguments failed their Standard Schema at runtime. The issue
   * list is on `cause`; the command did not run. A resource entry shows this code in its error
   * snapshot instead of throwing. Fix the arguments.
   */
  argsInvalid: 'ARGS_INVALID',
  /**
   * A `restricted` or `isolated` effect called something its grants do not allow: a resource
   * command outside `part.grants.resources`, a state write outside the `part.grants.state`
   * prefixes, or a dispatch or part reference into another blueprint. The call is refused and
   * reported once; grant the operation in the application's trust configuration if it is intended.
   */
  effectForbidden: 'EFFECT_FORBIDDEN',
  /**
   * An `isolated` effect ran while no isolated runner was registered on the `effect` Feature.
   * Install an isolated runner plugin before running it.
   */
  effectIsolationUnavailable: 'EFFECT_ISOLATION_UNAVAILABLE',
  /**
   * `defineStateStore` got a namespace that does not match `^[a-z][a-zA-Z0-9]*$` or is one of the
   * reserved `page`, `section`, `part`, or whose `source` is not `context` or `signals` (thrown
   * synchronously as a TypeError). Pick another name and declare a writable source class; the
   * default store is replaced with `defaultStateStore` instead.
   */
  stateStoreInvalid: 'STATE_STORE_INVALID',
  /**
   * An explicit state read or write, `seed`, `status`, `load` or `stateStores.handle` named a
   * namespace no live plugin generation serves (or `page`/`section`/`part` for `handle`).
   * Rendering, derive and resource-parameter reads return `undefined` instead and report this code
   * once per period the namespace stays unregistered. Install the plugin that registers the store.
   */
  stateNamespaceUnknown: 'STATE_NAMESPACE_UNKNOWN',
  /**
   * A plugin registered a namespace (or a `defaultStateStore`) another plugin name already holds;
   * the later plugin fails to install and the earlier one is unchanged. Replacing a plugin of the
   * same name is not a conflict. Use one owner per namespace.
   */
  stateStoreConflict: 'STATE_STORE_CONFLICT',
  /**
   * An asynchronous `create` of a store rejected; reported through the host diagnostics with the
   * rejection on `cause`. The plugin stays installed; the namespace is unregistered unless another
   * generation serves it.
   */
  stateStoreCreateFailed: 'STATE_STORE_CREATE_FAILED',
  /**
   * An asynchronous `get` of a store rejected; reported every time with the rejection on `cause`.
   * The path keeps its cached value and shows `status: 'error'` until a later read succeeds.
   */
  stateStoreReadFailed: 'STATE_STORE_READ_FAILED',
  /**
   * An asynchronous `set` of a store rejected; reported every time with the rejection on `cause`.
   * The cached value is unchanged and the path shows `status: 'error'`.
   */
  stateStoreWriteFailed: 'STATE_STORE_WRITE_FAILED',
  /**
   * A store or default-store equality function threw or returned a thenable; reported with the
   * failure on `cause`, and the value is treated as changed. Keep `equals` synchronous and total.
   */
  stateEqualsFailed: 'STATE_EQUALS_FAILED',
  /**
   * Releasing a store failed. The host reports a new error with this code whose `cause` is the
   * `dispose` failure; `composeStore` also tags the `AggregateError` it builds when several layers
   * fail. Other stores are still released.
   */
  stateStoreDisposeFailed: 'STATE_STORE_DISPOSE_FAILED',
  /**
   * A plugin install failed (a store `create` or `catalog.register` threw) and releasing an already
   * created store synchronously threw too. The install fails with an `AggregateError` carrying this
   * code; `errors[0]` and `cause` are the original failure, followed by the release failures.
   */
  stateStoreRollbackFailed: 'STATE_STORE_ROLLBACK_FAILED',
  /**
   * Merged plugin options failed the factory's `schema`, a required option is missing, or options
   * were given to a static plugin (host config or group params naming it, or `configure`). Nothing
   * is installed or changed; issues are on `cause`.
   */
  pluginOptionsInvalid: 'PLUGIN_OPTIONS_INVALID',
  /**
   * A plugin group's name equals an installed plugin or group name. No member is installed; rename
   * the group.
   */
  pluginGroupConflict: 'PLUGIN_GROUP_CONFLICT',
  /**
   * `host.ready()` failed: at least one plugin's `ready` rejected. Thrown as an `AggregateError`
   * whose `errors` hold the original rejections in install order.
   */
  hostNotReady: 'HOST_NOT_READY',
  /**
   * `host.ready({ timeoutMs })` gave up before every plugin settled; the message names the pending
   * plugins. Readiness continues in the background.
   */
  hostReadyTimeout: 'HOST_READY_TIMEOUT',
  /**
   * One plugin generation's `ready` rejected. Reported once through `onError` with the rejection on
   * `cause`; `host.ready()` rejects separately with HOST_NOT_READY.
   */
  pluginReadyFailed: 'PLUGIN_READY_FAILED',
  /**
   * A second plugin name declared an extension kind another plugin already owns. The install fails;
   * contribute definitions of that kind through `extensions` instead of redeclaring it.
   */
  kindConflict: 'KIND_CONFLICT',
  /**
   * A Feature registration method received an owner that the host did not issue, or one issued to a
   * released generation. Pass the owner `onInstall` received.
   */
  ownerInvalid: 'OWNER_INVALID',
  /**
   * `project.plugin(params)` named a member that does not exist or does not accept options (a
   * static member). Thrown synchronously at the call; fix the key to a factory member's name.
   */
  projectParamsUnknown: 'PROJECT_PARAMS_UNKNOWN',
  /**
   * One plugin generation listed the same `id@major` twice. Nothing of the generation is registered
   * (checked before any write); remove the duplicate, or fix the remote snapshot whose version was
   * rejected because of it.
   */
  definitionDuplicate: 'DEFINITION_DUPLICATE',
  /**
   * A catalog change listener threw or returned a rejected promise. Reported once through `onError`
   * with the original error on `cause`; the other listeners and the host are unaffected. Fix the
   * listener.
   */
  catalogListenerFailed: 'CATALOG_LISTENER_FAILED',
  /**
   * `blueprint.unload` finished but one or more renderer mounts threw from `unmount()`. Thrown as
   * an `AggregateError` whose `errors` hold the original errors in execution (reverse creation)
   * order. The blueprint is already removed; check the renderer's cleanup, do not retry the
   * unload.
   */
  blueprintUnloadFailed: 'BLUEPRINT_UNLOAD_FAILED',
  /**
   * `part.confirm@1` could not open its dialog: no dialog outlet is provided, the confirm fragment
   * is not in the catalog or its synthetic blueprint has errors (issues on `cause`), or an open
   * dialog lost its fragment or outlet in a plugin change. Install the dom plugin and a plugin
   * providing the confirm fragment, or configure `confirmFragment`.
   */
  dialogUnavailable: 'DIALOG_UNAVAILABLE',
  /**
   * `part.form.submit@1` named a state path with no mounted form node; no effect ran. Submit only
   * while the form is mounted.
   */
  formNotMounted: 'FORM_NOT_MOUNTED',
  /**
   * Reading, parsing or writing a `persist: 'local'` state value failed. Reported through `onError`
   * with the original error on `cause`; the in-memory value is used. Check the storage quota or
   * clear the broken key.
   */
  statePersistFailed: 'STATE_PERSIST_FAILED',
  /**
   * `defineCommandMaterials` skipped commands whose input schema is not an object; reported once
   * through `onError` with the names in `detail`. Fix the command schema or exclude it with
   * `include`.
   */
  commandDescriptorSkipped: 'COMMAND_DESCRIPTOR_SKIPPED',
  /**
   * A `then` step failed with no `catch` handling it, or the `catch` step itself failed. Reported
   * through `onError` with the step's original error on `cause`; the chain has stopped. Fix the
   * step effect or the catch.
   */
  chainStepFailed: 'CHAIN_STEP_FAILED',
  /**
   * Writing a subscription's `into` record failed (for example a namespace without a serving
   * store). Reported with the write error on `cause`; the effect result is unaffected. Use a
   * writable state path.
   */
  intoWriteFailed: 'INTO_WRITE_FAILED',
  /**
   * One `$merge` item of subscription arguments did not evaluate to a plain object; it was skipped
   * and the other items merged. Reported once per dispatch item. Fix the item's reference.
   */
  argsMergeSkipped: 'ARGS_MERGE_SKIPPED',
  /**
   * A generated write command needs `expectedVersion` and neither its arguments, the subscription's
   * `version` nor the form's version gave one; no request was sent. Bind a version source. Same
   * code as the command service's input rejection, so callers branch on one code.
   */
  commandInputInvalid: 'COMMAND_INPUT_INVALID',
  /**
   * A derive not declared `async: true` returned a promise. Thrown on its first computation;
   * declare `async: true` (bindings then read a `{ status, data, error }` snapshot) or compute
   * synchronously.
   */
  deriveAsyncUndeclared: 'DERIVE_ASYNC_UNDECLARED',
  /**
   * A derive's evaluated args failed its args schema; issues in `detail`. Fix the `$derive` args
   * written at the reference.
   */
  deriveArgsInvalid: 'DERIVE_ARGS_INVALID',
  /**
   * An interface table (`http-api`) failed its check when its plugin installed; `problems` lists
   * rule and path of each. Nothing of the table was registered; fix the table.
   */
  httpApiInvalid: 'HTTP_API_INVALID',
  /**
   * A request of an interface table ran while no HTTP transport (`defineHttpTransport`) was
   * installed. Install a transport plugin (for example the dom plugin's `httpFetchPlugin`); install
   * order does not matter.
   */
  httpTransportMissing: 'HTTP_TRANSPORT_MISSING',
  /**
   * A request ended with a non-2xx status (`status`, `statusText`, `body` truncated to 64 KiB,
   * `operation` on the error) or the transport failed (`status: 0`, the transport error on
   * `cause`). Aborts are not coded; they reject with the abort reason.
   */
  httpRequestFailed: 'HTTP_REQUEST_FAILED',
  /**
   * A 2xx response body could not be decoded or does not match the operation's `result` schema;
   * `issues` lists the mismatching paths. The server answered something the table does not
   * describe.
   */
  httpResultInvalid: 'HTTP_RESULT_INVALID',
  /**
   * A request interceptor's `onRequest` or `onResponse` threw (`interceptor` is its id, the thrown
   * error on `cause`), or an `onError` threw a new error that does not reach the original (then an
   * AggregateError of both).
   */
  requestInterceptorFailed: 'REQUEST_INTERCEPTOR_FAILED',
  /**
   * An interceptor called `retry` a fourth time for one original request; the original failure is
   * on `cause`. Stop retrying or fix the cause of the failure.
   */
  requestRetryExhausted: 'REQUEST_RETRY_EXHAUSTED',
  /**
   * A remote module plugin (`remote:*`) tried to register request interceptors. Interceptors see
   * tokens, so only plugins assembled by the application may register them.
   */
  interceptorForbidden: 'INTERCEPTOR_FORBIDDEN',
  /**
   * `createPartHost` received more than one resource engine plugin. A host has one engine: keep
   * one, or swap later with `host.replace(RESOURCE_ENGINE_PLUGIN, other)`.
   */
  resourceEngineConflict: 'RESOURCE_ENGINE_CONFLICT',
  /**
   * Reported once per host (never thrown) when a resource asks for `refetchOnFocus`,
   * `refetchOnReconnect` or `pollInBackground` but no plugin provides the `part.environment`
   * service. Those options then do nothing; install the dom plugin or drop the options.
   */
  environmentMissing: 'ENVIRONMENT_MISSING',
  /**
   * A hook not declared `async` returned a promise. The renderer treats it as a failed hook;
   * declare `async: true` so readers get a `{ status, data, error }` snapshot, or return the
   * value.
   */
  hookAsyncUndeclared: 'HOOK_ASYNC_UNDECLARED',
  /**
   * Evaluated hook arguments, or the arguments of a hook action called through `part.hook.call@1`,
   * fail their schema (`detail.issues` lists the paths). Fix the metadata or the action call.
   */
  hookArgsInvalid: 'HOOK_ARGS_INVALID',
  /**
   * A hook's `react` function threw while rendering; the original error is on `cause`. The node
   * fails like a part render failure; fix the hook or its arguments.
   */
  hookFailed: 'HOOK_FAILED',
  /**
   * A hook emitted an event its definition does not declare in `events`. Reported, never
   * dispatched; declare the event or stop emitting it.
   */
  hookEventUnknown: 'HOOK_EVENT_UNKNOWN',
  /**
   * `part.hook.call@1` named an action the hook definition does not declare in `actions`, or the
   * mounted hook did not return a function of that name. Fix the action name.
   */
  hookActionUnknown: 'HOOK_ACTION_UNKNOWN',
  /**
   * `part.hook.call@1` targeted a node instance whose hook is not mounted (never rendered, or
   * unmounted). Call it while the node is on screen, or guard the chain with a condition.
   */
  hookNotMounted: 'HOOK_NOT_MOUNTED',
  /**
   * Reported once per hook id per host (never thrown) when the active renderer cannot call hooks.
   * The node renders without its hooks and `$hook` reads undefined.
   */
  hookRendererUnsupported: 'HOOK_RENDERER_UNSUPPORTED',
  /**
   * A `queue` subscription already holds 100 waiting triggers; the new trigger is dropped and
   * reported (never thrown). Slow down the source or pick `exhaust`.
   */
  subscriptionQueueFull: 'SUBSCRIPTION_QUEUE_FULL',
  /**
   * Two `part:state-backend` plugins in one `createPartHost` plugin list. A host holds one part
   * state backend; install one and swap it later with `host.replace(PART_STATE_BACKEND_PLUGIN,
   * other)`.
   */
  stateBackendConflict: 'STATE_BACKEND_CONFLICT',
  /**
   * A `defineReducer` `reduce` threw for a `part.dispatch@1` action; the original error is on
   * `cause`. The action does not apply and the chain fails at that step (its `catch` runs). Make
   * the reducer total and pure.
   */
  stateReducerFailed: 'STATE_REDUCER_FAILED',
  /**
   * Reported once per host (never thrown) when a subscription names a `transition` but the active
   * part state backend cannot run transitions (the default backend). The chain runs as a normal
   * blocking chain; install a backend with transitions (the React one) for non-blocking writes.
   */
  transitionUnsupported: 'TRANSITION_UNSUPPORTED',
  /**
   * A `format: 'handle'` value names a handle key the renderer's handle table does not hold (never
   * created, or its node unmounted). Pass a handle read from a mounted `react.ref@1` or
   * `react.callback@1`.
   */
  handleUnknown: 'HANDLE_UNKNOWN',
  /**
   * Reported (never thrown) when a `part:error` rate window ends with dropped dispatches: more than
   * `ERROR_EVENT_RATE` errors arrived in one second. `detail.dropped` is the number not dispatched;
   * `onError` already received each of them. Sample in the reporting service if the volume
   * matters.
   */
  errorEventsDropped: 'ERROR_EVENTS_DROPPED',
  /**
   * Reported once per host (never thrown) when a node declares a `boundary` layer but the active
   * renderer cannot render boundaries (a non-React renderer). The layer is ignored; failures keep
   * the renderer's own handling.
   */
  boundaryRendererUnsupported: 'BOUNDARY_RENDERER_UNSUPPORTED',
  /**
   * Two router engine plugins (`part:router-engine`, from `defineRouterEngine`) in one
   * `createPartHost` plugin list. A host holds one router engine; install one and swap it later
   * with `host.replace(ROUTER_ENGINE_PLUGIN, other)`.
   */
  routerEngineConflict: 'ROUTER_ENGINE_CONFLICT',
  /**
   * A `state.patch@1` operation is malformed or does not fit its target (TypeError):
   * `detail.reason` is the `PatchFailureReason` (`not-array`, `not-object`, `match-ambiguous`,
   * `namespace-mixed`, `update-async`, `index-after-structural`, `shape`) and `detail.op` the
   * operation's position. Nothing was written. Fix the metadata.
   */
  statePatchInvalid: 'STATE_PATCH_INVALID',
  /**
   * A `state.patch@1` `match`, `before`, `after` or `from` found no item, or an index is out of
   * range; `detail.op` is the operation's position. Nothing was written. Locate an existing item or
   * insert it first.
   */
  statePatchTargetMissing: 'STATE_PATCH_TARGET_MISSING',
  /**
   * A `state.patch@1` `update` derive threw, or the external store's `set` rejected; the original
   * error is on `cause` and `detail.op` names the operation when one failed. The step fails into
   * the subscription `catch`; a rejection after the chain ended is reported once.
   */
  statePatchFailed: 'STATE_PATCH_FAILED',
  /**
   * A store action call's args failed the action's `args` schema (`detail.issues`), or
   * `defineStateStore` declared an action name outside `/^[a-z][a-zA-Z0-9]*$/` (TypeError). Fix the
   * metadata call or the store definition.
   */
  stateStoreActionInvalid: 'STATE_STORE_ACTION_INVALID',
  /**
   * A store action's `run` threw or rejected; the original error is on `cause`. The step fails into
   * the subscription `catch`.
   */
  stateStoreActionFailed: 'STATE_STORE_ACTION_FAILED',
  /**
   * Two scheduler plugins (`part:scheduler`, from `defineScheduler`) in one `createPartHost` plugin
   * list. A host holds one scheduler; install one and swap it later with
   * `host.replace(SCHEDULER_PLUGIN, other)`.
   */
  schedulerConflict: 'SCHEDULER_CONFLICT',
  /**
   * Reported once per host and (mode, fallback) pair, never thrown: the default scheduler ran a
   * step `schedule` with a fallback (`frame`, `idle` and `yield` on `setTimeout(0)`, a `task`
   * priority ignored). `detail` is `{ mode, fallback }`; the chain result is unchanged. Install a
   * browser scheduler (part-plugin-dom) for the native timing.
   */
  scheduleFallback: 'SCHEDULE_FALLBACK',
  /**
   * `defineMessages` or `defineLocales` received invalid input (invalid BCP 47 tag, malformed
   * namespace or key, syntax error in an inline message, or non-inline default locale catalog).
   * Thrown synchronously as a TypeError with any syntax issues on `cause`. Fix the definition.
   */
  messagesInvalid: 'MESSAGES_INVALID',
  /**
   * `setLocale` or `part.locale.set@1` received an invalid tag or one that does not match any
   * supported locale (or no plugin registered `locales`). Thrown as a RangeError; state is
   * unchanged.
   */
  localeUnsupported: 'LOCALE_UNSUPPORTED',
  /**
   * A lazy message catalog loader rejected or returned an invalid catalog. Reported once through
   * the resource store path with the original error on `cause`; fallback continues and plugin
   * readiness still resolves.
   */
  messagesLoadFailed: 'MESSAGES_LOAD_FAILED',
  /**
   * No locale in the fallback chain contained the requested message key, or the full message name
   * had invalid syntax. Reported once per `(locale, name)`; the full message name is rendered.
   */
  messageMissing: 'MESSAGE_MISSING',
  /**
   * Formatting a message failed because a placeholder argument was missing or could not be
   * formatted by `Intl` (the `Intl` RangeError or TypeError stays on `cause`). Reported once per
   * `(locale, name)`; the missing placeholder is kept literally.
   */
  messageFormatFailed: 'MESSAGE_FORMAT_FAILED',
  /**
   * Two message namespaces registered an error-to-message mapping for the same `(source, code)`
   * pair. Reported once; the earlier registration stays.
   */
  messageErrorConflict: 'MESSAGE_ERROR_CONFLICT'
} as const

/** Value union of every `part.host` error code. */
export type IPartHostErrorCode = (typeof PartHostErrorCode)[keyof typeof PartHostErrorCode]
