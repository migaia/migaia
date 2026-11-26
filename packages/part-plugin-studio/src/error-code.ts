/** Stable error domain owned by this code table; it names the in-site editor. */
export const ERROR_SOURCE = 'part.studio' as const

/** The single declaration site for `part.studio` error codes. Code values are public API. */
export const PartStudioErrorCode = {
  /**
   * An edit (local or from the remote editor) was rejected by the rules. Not reported to `onError`:
   * the issues are returned and shown in the issue list.
   */
  patchRejected: 'STUDIO_PATCH_REJECTED',
  /** Saving a draft failed (network or HTTP error). The panel shows it; edits stay for a retry. */
  draftFailed: 'STUDIO_DRAFT_FAILED',
  /** Another plugin (another owner name) already registered a panel with this id. */
  panelDuplicate: 'STUDIO_PANEL_DUPLICATE',
  /**
   * A structure function, `fieldOps` or a draft edit got an address (or a patch path) that is not
   * in the current page document, usually because the document changed elsewhere. Nothing was
   * changed; the caller re-reads the document and the selection, then retries.
   */
  addressUnknown: 'STUDIO_ADDRESS_UNKNOWN',
  /**
   * A structure operation is not legal (moving a node into its own subtree, touching the root,
   * index out of range, unknown slot, siblings not adjacent or under different parents, container
   * missing). The error carries `reason`; the caller sends no patch and shows the reason.
   */
  structureInvalid: 'STUDIO_STRUCTURE_INVALID',
  /**
   * `attach` got a canvas address of the editor's own origin; sandbox flags do not change this. The
   * caller uses a preview address of another origin; nothing is connected.
   */
  canvasNotIsolated: 'STUDIO_CANVAS_NOT_ISOLATED',
  /**
   * The generation a canvas call belonged to ended (close, re-attach or re-open, canvas reload,
   * closed site window); the reason is on `cause`. Not retried; tracked drafts are pushed again by
   * the next generation.
   */
  canvasClosed: 'STUDIO_CANVAS_CLOSED',
  /**
   * The canvas could not install pushed remote modules (integrity, import or install failure); the
   * original error is on `cause`. The waiting page document is not sent; the caller pushes fixed
   * modules.
   */
  modulesFailed: 'STUDIO_MODULES_FAILED',
  /**
   * The canvas got `modules` but its entry configured no module loader. The canvas entry injects
   * the loader (`sync.modules`).
   */
  modulesUnsupported: 'STUDIO_MODULES_UNSUPPORTED',
  /**
   * A `part.studio` request or a studio effect argument has the wrong shape (missing field, wrong
   * type, unknown drag session, unknown field, unopened page). A caller defect; fix the call.
   */
  requestInvalid: 'STUDIO_REQUEST_INVALID',
  /**
   * `tryResource` failed: unknown resource or command, invalid parameters, or the resource threw.
   * The original error is on `cause`; the caller shows it and retries with other input.
   */
  resourceTrialFailed: 'STUDIO_RESOURCE_TRIAL_FAILED',
  /**
   * `dropTargets` got a material id the canvas catalog does not have (an online material not yet
   * pinned and pushed). The caller pins the material and pushes its modules first.
   */
  materialUnknown: 'STUDIO_MATERIAL_UNKNOWN',
  /**
   * An edit command carried a stale `base` revision that does not match the current document
   * revision; refresh or merge before retrying.
   */
  editConflict: 'EDIT_CONFLICT'
} as const

/** Value union of every `part.studio` error code. */
export type IPartStudioErrorCode = (typeof PartStudioErrorCode)[keyof typeof PartStudioErrorCode]

/** Studio error instance carrying `source`, `code`, and optional structured `detail`. */
export type IStudioCodedError = Error & {
  readonly source: typeof ERROR_SOURCE
  readonly code: IPartStudioErrorCode
  readonly detail?: Readonly<Record<string, unknown>>
}

/**
 * Constructs a native Error tagged with `ERROR_SOURCE` (`part.studio`) and `code`, retaining
 * optional `cause` and structured `detail`.
 */
export function createStudioError(
  code: IPartStudioErrorCode,
  message: string,
  cause?: unknown,
  detail?: Readonly<Record<string, unknown>>
): IStudioCodedError {
  /** Native Error instance preserving stack and optional underlying cause. */
  const error = cause === undefined ? new Error(message) : new Error(message, { cause })
  return Object.assign(error, {
    source: ERROR_SOURCE,
    code,
    ...(detail !== undefined ? { detail } : {})
  })
}
