/**
 * Global browser keyboard shortcut registry and landmark focus helpers (`@migaia/part-plugin-dom`).
 * Supports cross-platform `'mod+k'` (`metaKey || ctrlKey`), modifier combinations (`ctrl`, `meta`,
 * `alt`, `shift`), editable-target filtering, and idempotent disposal.
 */

/** Parsed normalized representation of a declarative keyboard shortcut combination string. */
export type IParsedShortcut = {
  /** Normalized lowercase key name (for example `'k'`, `'escape'`, `'f6'`, `'enter'`). */
  readonly key: string
  /** True when either `metaKey` (macOS Command) or `ctrlKey` (Windows/Linux Control) must be held. */
  readonly mod: boolean
  /** True when `ctrlKey` specifically must be held. */
  readonly ctrl: boolean
  /** True when `metaKey` specifically must be held. */
  readonly meta: boolean
  /** True when `altKey` must be held. */
  readonly alt: boolean
  /** True when `shiftKey` must be held. */
  readonly shift: boolean
}

/** Single keyboard shortcut registration entry accepted by `KeyboardShortcutRegistry`. */
export type IShortcutBinding = {
  /** Shortcut chord string (for example `'mod+k'`, `'Escape'`, `'F6'`, `'ctrl+shift+p'`). */
  readonly combo: string
  /** Handler invoked when a matching `keydown` event fires. */
  readonly run: (event: KeyboardEvent) => void
  /** When true, calls `event.preventDefault()` before invoking `run`. */
  readonly preventDefault?: boolean
  /** When true, calls `event.stopPropagation()` before invoking `run`. */
  readonly stopPropagation?: boolean
  /**
   * When false, skips firing while focus is inside `<input>`, `<textarea>`, `<select>`, or a
   * `contentEditable` element. Defaults to `false` for plain single-key shortcuts and `true` when
   * `mod`/`ctrl`/`meta`/`alt` is held or key is `'escape'` / function keys (`F1`-`F12`).
   */
  readonly allowInInput?: boolean
}

/** Internal compiled shortcut entry pairing parsed chord metadata with the original binding. */
type ICompiledShortcut = {
  readonly parsed: IParsedShortcut
  readonly binding: IShortcutBinding
  readonly allowInInput: boolean
}

/** Function-key pattern (`f1` through `f12`) allowed inside editable controls by default. */
const FUNCTION_KEY_PATTERN = /^f(?:[1-9]|1[0-2])$/

/** Normalizes a key token to lowercase canonical form matching `KeyboardEvent.key.toLowerCase()`. */
function normalizeKeyToken(raw: string): string {
  /** Trimmed lowercase key token. */
  const token = raw.trim().toLowerCase()
  if (token === 'esc') return 'escape'
  if (token === 'space' || token === 'spacebar') return ' '
  return token
}

/**
 * Parses a shortcut combination string (for example `'mod+k'`, `'Escape'`, `'ctrl+shift+p'`) into
 * an `IParsedShortcut` structure in O(parts).
 */
export function parseShortcutCombo(combo: string): IParsedShortcut {
  /** Non-empty `+`-separated chord tokens. */
  const tokens = combo.split('+').map((part) => part.trim())
  /** Modifier flags accumulated across prefix tokens. */
  let mod = false
  let ctrl = false
  let meta = false
  let alt = false
  let shift = false
  /** Primary non-modifier key token. */
  let key = ''
  for (const raw of tokens) {
    /** Lowercase token tested against modifier aliases. */
    const lower = raw.toLowerCase()
    if (lower === 'mod' || lower === 'cmdorctrl') mod = true
    else if (lower === 'ctrl' || lower === 'control') ctrl = true
    else if (lower === 'meta' || lower === 'cmd' || lower === 'command') meta = true
    else if (lower === 'alt' || lower === 'option') alt = true
    else if (lower === 'shift') shift = true
    else if (raw.length > 0) key = normalizeKeyToken(raw)
  }
  return { key, mod, ctrl, meta, alt, shift }
}

/** Returns true when `target` is an editable text input, textarea, select, or contentEditable node. */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (target === null || typeof target !== 'object') return false
  /** Candidate DOM element inspected for editable tag/attribute state. */
  const el = target as {
    readonly tagName?: string
    readonly isContentEditable?: boolean
  }
  if (el.isContentEditable === true) return true
  /** Uppercase tag name when available. */
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : ''
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}

/** Returns true when `event` matches every key and modifier constraint in `parsed`. */
export function matchesShortcut(event: KeyboardEvent, parsed: IParsedShortcut): boolean {
  if (parsed.key.length === 0) return false
  if (event.key.toLowerCase() !== parsed.key) return false
  if (parsed.mod) {
    if (!event.metaKey && !event.ctrlKey) return false
  } else {
    if (event.ctrlKey !== parsed.ctrl) return false
    if (event.metaKey !== parsed.meta) return false
  }
  if (event.altKey !== parsed.alt) return false
  if (event.shiftKey !== parsed.shift) return false
  return true
}

/**
 * Computes default editable-target eligibility for a parsed shortcut when `allowInInput` is
 * omitted.
 */
function defaultAllowInInput(parsed: IParsedShortcut): boolean {
  return (
    parsed.mod ||
    parsed.ctrl ||
    parsed.meta ||
    parsed.alt ||
    parsed.key === 'escape' ||
    FUNCTION_KEY_PATTERN.test(parsed.key)
  )
}

/**
 * Stateful browser keyboard shortcut registry owning a single `keydown` listener on a target
 * (`window` by default) with deterministic O(bindings) dispatch and idempotent disposal.
 */
export class KeyboardShortcutRegistry {
  /** Compiled shortcut bindings evaluated in registration order. */
  readonly #entries: ICompiledShortcut[] = []
  /** Attached DOM event target when listening. */
  #target: EventTarget | undefined

  /** Registers one shortcut binding; returns a disposer removing only that binding. */
  register(binding: IShortcutBinding): () => void {
    /** Parsed chord structure for `binding.combo`. */
    const parsed = parseShortcutCombo(binding.combo)
    /** Compiled entry stored in `#entries`. */
    const entry: ICompiledShortcut = {
      parsed,
      binding,
      allowInInput: binding.allowInInput ?? defaultAllowInInput(parsed)
    }
    this.#entries.push(entry)
    return () => {
      /** Index of `entry` inside `#entries`. */
      const idx = this.#entries.indexOf(entry)
      if (idx >= 0) this.#entries.splice(idx, 1)
    }
  }

  /**
   * Attaches the single `keydown` listener to `target` (defaults to `window`) and returns a
   * disposer.
   */
  attach(target?: EventTarget): () => void {
    /** Resolved event target (`window` in browser environments). */
    const resolvedTarget = target ?? (typeof window !== 'undefined' ? window : undefined)
    if (resolvedTarget === undefined) return this.dispose
    if (this.#target !== undefined && this.#target !== resolvedTarget) {
      this.#target.removeEventListener('keydown', this.#onKeyDown)
    }
    this.#target = resolvedTarget
    resolvedTarget.addEventListener('keydown', this.#onKeyDown)
    return this.dispose
  }

  /** Dispatches matching registered shortcuts on `keydown`. */
  #onKeyDown = (rawEvent: Event): void => {
    /** KeyboardEvent view of the incoming DOM event. */
    const event = rawEvent as KeyboardEvent
    /** True when the event originated from an editable form/text control. */
    const editable = isEditableTarget(event.target)
    for (const entry of this.#entries) {
      if (editable && !entry.allowInInput) continue
      if (!matchesShortcut(event, entry.parsed)) continue
      if (entry.binding.preventDefault === true) event.preventDefault()
      if (entry.binding.stopPropagation === true) event.stopPropagation()
      entry.binding.run(event)
    }
  }

  /** Detaches the `keydown` listener and clears all registered bindings (idempotent). */
  dispose = (): void => {
    if (this.#target !== undefined) {
      this.#target.removeEventListener('keydown', this.#onKeyDown)
      this.#target = undefined
    }
    this.#entries.length = 0
  }
}

/**
 * Registers a list of global keyboard shortcuts on `target` (defaults to `window`) using a single
 * `keydown` listener and returns an idempotent disposer.
 */
export function registerKeyboardShortcuts(
  bindings: readonly IShortcutBinding[],
  target?: EventTarget
): () => void {
  /** Dedicated shortcut registry owning listener lifecycle for `bindings`. */
  const registry = new KeyboardShortcutRegistry()
  for (const binding of bindings) registry.register(binding)
  return registry.attach(target)
}

/**
 * Focuses the first focusable DOM element matching `selector` within `root` (defaults to
 * `document`), returning `true` when focus succeeded and `false` in SSR or on miss.
 */
export function focusElement(selector: string, root?: ParentNode): boolean {
  /** Query root defaulting to `document`. */
  const container = root ?? (typeof document !== 'undefined' ? document : undefined)
  if (container === undefined) return false
  /** Matched target element. */
  const el = container.querySelector<HTMLElement>(selector)
  if (el === null || typeof el.focus !== 'function') return false
  el.focus()
  return true
}
