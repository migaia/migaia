// @vitest-environment jsdom
/**
 * Built-in React hook units (`hooks-react`) and the native React context runtime (`context-react`):
 * each hook wraps its React primitive with an `enabled` switch and value-only deps, and a context
 * read inside its provider returns the value, falls back to the default, or throws the coded
 * `CONTEXT_MISSING` error.
 */
import { startTransition, type ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ERROR_SOURCE,
  ReactHookErrorCode,
  useReactActionState,
  useReactCallback,
  useReactDeferred,
  useReactFormStatus,
  useReactId,
  useReactMemo,
  useReactOptimistic,
  useReactState,
  useReactTransition
} from '../src/hooks-react/index.ts'
import type { IReactActionStateArgs } from '../src/hooks-react/hooks/action-state.ts'
import type { IReactCallbackArgs } from '../src/hooks-react/hooks/callback.ts'
import type { IReactMemoArgs } from '../src/hooks-react/hooks/memo.ts'
import type { IReactOptimisticArgs } from '../src/hooks-react/hooks/optimistic.ts'
import type { IReactStateArgs } from '../src/hooks-react/hooks/state.ts'
import type { IReactTransitionArgs } from '../src/hooks-react/hooks/transition.ts'
import {
  CONTEXT_REACT_ERROR_SOURCE,
  ContextReactErrorCode,
  createReactContext,
  useReactContextField,
  useReactContextValue,
  type IReactContextHandle
} from '../src/context-react/runtime.ts'
import { flush, mount, type IMounted } from './helpers/runtime-render.tsx'

/** Holder a probe component writes its latest hook result into. */
type IHolder<T> = { current?: T }

/** Roots unmounted after each test. */
const mounted: IMounted[] = []

afterEach(async () => {
  for (const root of mounted.splice(0)) await root.unmount()
  vi.restoreAllMocks()
})

/** Mounts `element` and tracks the root for cleanup. */
async function render(element: ReactNode): Promise<IMounted> {
  /** Mounted root. */
  const root = await mount(element)
  mounted.push(root)
  return root
}

/** Calls `useReactState`. */
function StateProbe(props: {
  readonly args?: IReactStateArgs<number>
  readonly out: IHolder<ReturnType<typeof useReactState<number>>>
}) {
  props.out.current = useReactState<number>(props.args)
  return null
}

describe('useReactState', () => {
  it('sets, updates and resets the value while enabled and ignores writes when disabled', async () => {
    /** Hook result. */
    const out: IHolder<ReturnType<typeof useReactState<number>>> = {}
    const root = await render(<StateProbe args={{ initial: 1 }} out={out} />)
    await flush(() => out.current?.set(5))
    await flush(() => out.current?.set((n) => n + 1))
    expect(out.current?.value).toBe(6)
    await flush(() => out.current?.reset())
    expect(out.current?.value).toBe(1)
    await root.rerender(<StateProbe args={{ initial: 1, enabled: false }} out={out} />)
    await flush(() => out.current?.set(9))
    await flush(() => out.current?.reset())
    expect(out.current?.value).toBe(1)
  })
})

/** Calls `useReactTransition`. */
function TransitionProbe(props: {
  readonly args?: IReactTransitionArgs
  readonly out: IHolder<ReturnType<typeof useReactTransition>>
}) {
  props.out.current = useReactTransition(props.args)
  return null
}

describe('useReactTransition', () => {
  it('runs the given task, else the configured onStart, and nothing when disabled', async () => {
    /** Configured fallback. */
    const onStart = vi.fn()
    /** Explicit task. */
    const task = vi.fn()
    /** Hook result. */
    const out: IHolder<ReturnType<typeof useReactTransition>> = {}
    const root = await render(<TransitionProbe args={{ onStart }} out={out} />)
    expect(out.current?.isPending).toBe(false)
    await flush(() => out.current?.start(task))
    await flush(() => out.current?.start())
    expect([task.mock.calls.length, onStart.mock.calls.length]).toEqual([1, 1])
    await root.rerender(<TransitionProbe args={{ onStart, enabled: false }} out={out} />)
    await flush(() => out.current?.start(task))
    expect(task).toHaveBeenCalledTimes(1)
    await root.rerender(<TransitionProbe out={out} />)
    // No task and no onStart: nothing to run.
    await flush(() => out.current?.start())
    expect(onStart).toHaveBeenCalledTimes(1)
  })
})

/** Calls `useReactMemo`, capturing a thrown error instead of failing the render. */
function MemoProbe(props: {
  readonly args?: IReactMemoArgs<unknown>
  readonly out: IHolder<unknown>
  readonly error: IHolder<unknown>
}) {
  try {
    props.out.current = useReactMemo(props.args).value
  } catch (error) {
    props.error.current = error
  }
  return null
}

describe('useReactMemo', () => {
  it('computes from deps, falls back to the value or the deps, and bypasses when disabled', async () => {
    /** Memo value. */
    const out: IHolder<unknown> = {}
    /** Captured error. */
    const error: IHolder<unknown> = {}
    const root = await render(
      <MemoProbe
        args={{ compute: (deps) => (deps[0] as number) * 2, deps: [4] }}
        out={out}
        error={error}
      />
    )
    expect(out.current).toBe(8)
    await root.rerender(<MemoProbe args={{ value: 'fixed', deps: [1] }} out={out} error={error} />)
    expect(out.current).toBe('fixed')
    await root.rerender(<MemoProbe args={{ deps: ['only'] }} out={out} error={error} />)
    expect(out.current).toBe('only')
    await root.rerender(<MemoProbe args={{ deps: [1, 2] }} out={out} error={error} />)
    expect(out.current).toEqual([1, 2])
    await root.rerender(
      <MemoProbe args={{ deps: [1, 2], value: 'raw', enabled: false }} out={out} error={error} />
    )
    expect(out.current).toBe('raw')
    expect(error.current).toBeUndefined()
  })

  it('rejects a function dependency with a coded error', async () => {
    /** Memo value. */
    const out: IHolder<unknown> = {}
    /** Captured error. */
    const error: IHolder<unknown> = {}
    await render(<MemoProbe args={{ deps: [Symbol('s')] }} out={out} error={error} />)
    expect(error.current).toMatchObject({
      source: ERROR_SOURCE,
      code: ReactHookErrorCode.NON_VALUE_DEP,
      message: 'useReactMemo: deps[0] must be a value reference, got symbol'
    })
  })
})

/** Calls `useReactCallback`. */
function CallbackProbe(props: {
  readonly args?: IReactCallbackArgs<readonly [number], number>
  readonly out: IHolder<ReturnType<typeof useReactCallback<readonly [number], number>>>
}) {
  props.out.current = useReactCallback<readonly [number], number>(props.args)
  return null
}

/** Doubles `n`. */
function double(n: number): number {
  return n * 2
}

describe('useReactCallback', () => {
  it('invokes the latest function while enabled', async () => {
    /** Hook result. */
    const out: IHolder<ReturnType<typeof useReactCallback<readonly [number], number>>> = {}
    const root = await render(<CallbackProbe args={{ fn: double, deps: [1] }} out={out} />)
    expect(out.current?.invoke(3)).toBe(6)
    await root.rerender(<CallbackProbe args={{ fn: double, enabled: false }} out={out} />)
    expect(out.current?.invoke(3)).toBeUndefined()
    await root.rerender(<CallbackProbe out={out} />)
    expect(out.current?.invoke(3)).toBeUndefined()
  })
})

/** Calls the value hooks `useReactDeferred` and `useReactId`. */
function ValueProbe(props: {
  readonly value: string
  readonly enabled?: boolean
  readonly prefix?: string
  readonly out: IHolder<{ readonly deferred: string; readonly id: string }>
}) {
  /** Deferred copy of `value`. */
  const deferred = useReactDeferred<string>({ value: props.value, enabled: props.enabled })
  /** Stable id. */
  const id = useReactId(props.prefix === undefined ? undefined : { prefix: props.prefix })
  props.out.current = { deferred: deferred.value, id: id.id }
  return null
}

describe('useReactDeferred and useReactId', () => {
  it('returns the deferred value, or the raw value when disabled, and an optionally prefixed id', async () => {
    /** Hook results. */
    const out: IHolder<{ readonly deferred: string; readonly id: string }> = {}
    const root = await render(<ValueProbe value="a" out={out} />)
    expect(out.current?.deferred).toBe('a')
    /** Unprefixed id. */
    const rawId = out.current?.id ?? ''
    expect(rawId.length).toBeGreaterThan(0)
    await root.rerender(<ValueProbe value="b" enabled={false} prefix="field" out={out} />)
    expect(out.current?.deferred).toBe('b')
    expect(out.current?.id).toBe(`field-${rawId}`)
  })
})

/** Calls `useReactOptimistic`. */
function OptimisticProbe(props: {
  readonly args: IReactOptimisticArgs<unknown, unknown>
  readonly out: IHolder<ReturnType<typeof useReactOptimistic<unknown, unknown>>>
}) {
  props.out.current = useReactOptimistic<unknown, unknown>(props.args)
  return null
}

/** Promise held open until `release`, keeping a transition pending. */
class Hold {
  /** Pending promise. */
  readonly promise: Promise<void>
  /** Settles `promise`. */
  release!: () => void
  /** Creates the held promise. */
  constructor() {
    this.promise = new Promise<void>((resolve) => {
      this.release = resolve
    })
  }
}

/** Adds `value` optimistically inside a transition that waits for `hold`. */
function addInTransition(
  out: IHolder<ReturnType<typeof useReactOptimistic<unknown, unknown>>>,
  value: unknown,
  hold: Hold
): void {
  startTransition(async () => {
    out.current?.add(value)
    await hold.promise
  })
}

describe('useReactOptimistic', () => {
  it('shows replace, append and reducer updates during a pending transition', async () => {
    /** Hook result. */
    const out: IHolder<ReturnType<typeof useReactOptimistic<unknown, unknown>>> = {}
    /** Holds of the three transitions. */
    const holds = [new Hold(), new Hold(), new Hold()]
    const root = await render(<OptimisticProbe args={{ value: 'saved' }} out={out} />)
    await flush(() => addInTransition(out, 'draft', holds[0]))
    expect(out.current?.value).toBe('draft')
    await flush(() => holds[0].release())
    expect(out.current?.value).toBe('saved')
    await root.rerender(<OptimisticProbe args={{ value: [1], mode: 'append' }} out={out} />)
    await flush(() => addInTransition(out, 2, holds[1]))
    expect(out.current?.value).toEqual([1, 2])
    await flush(() => holds[1].release())
    await root.rerender(
      <OptimisticProbe
        args={{ value: 10, reducer: (current, next) => (current as number) + (next as number) }}
        out={out}
      />
    )
    await flush(() => addInTransition(out, 5, holds[2]))
    expect(out.current?.value).toBe(15)
    await flush(() => holds[2].release())
  })

  it('ignores updates while disabled', async () => {
    /** Hook result. */
    const out: IHolder<ReturnType<typeof useReactOptimistic<unknown, unknown>>> = {}
    /** Hold of the transition. */
    const hold = new Hold()
    await render(<OptimisticProbe args={{ value: 'saved', enabled: false }} out={out} />)
    await flush(() => addInTransition(out, 'draft', hold))
    expect(out.current?.value).toBe('saved')
    await flush(() => hold.release())
  })
})

/** Calls `useReactActionState`. */
function ActionProbe(props: {
  readonly args?: IReactActionStateArgs<unknown, unknown>
  readonly out: IHolder<ReturnType<typeof useReactActionState<unknown, unknown>>>
}) {
  props.out.current = useReactActionState<unknown, unknown>(props.args)
  return null
}

describe('useReactActionState', () => {
  it('runs the action, or keeps the payload by default, and ignores submits when disabled', async () => {
    /** Hook result. */
    const out: IHolder<ReturnType<typeof useReactActionState<unknown, unknown>>> = {}
    const root = await render(<ActionProbe args={{ initial: 0 }} out={out} />)
    await flush(() => out.current?.submit(7))
    expect(out.current?.state).toBe(7)
    await flush(() => out.current?.submit(undefined))
    expect(out.current?.state).toBe(7)
    expect(out.current?.isPending).toBe(false)
    await root.rerender(
      <ActionProbe
        args={{ initial: 0, action: (prev, payload) => (prev as number) + (payload as number) }}
        out={out}
      />
    )
    await flush(() => out.current?.submit(3))
    expect(out.current?.state).toBe(10)
    await root.rerender(<ActionProbe args={{ initial: 0, enabled: false }} out={out} />)
    await flush(() => out.current?.submit(99))
    expect(out.current?.state).toBe(10)
  })
})

/** Writes the form status outside any form. */
function FormStatusProbe(props: { readonly out: IHolder<ReturnType<typeof useReactFormStatus>> }) {
  props.out.current = useReactFormStatus()
  return null
}

describe('useReactFormStatus', () => {
  it('reports an idle status outside a submitting form', async () => {
    /** Hook result. */
    const out: IHolder<ReturnType<typeof useReactFormStatus>> = {}
    await render(<FormStatusProbe out={out} />)
    expect(out.current).toEqual({ pending: false, method: null, action: null })
  })
})

/** Shape of the shop context. */
type IShop = { readonly currency: string; readonly locale: string }

/** Reads the whole context value and one field, capturing a thrown error. */
function ContextProbe(props: {
  readonly handle: IReactContextHandle<IShop>
  readonly out: IHolder<{ readonly value: IShop; readonly currency: string }>
  readonly error: IHolder<unknown>
}) {
  try {
    props.out.current = {
      value: useReactContextValue(props.handle),
      currency: useReactContextField(props.handle, 'currency')
    }
  } catch (error) {
    props.error.current = error
  }
  return null
}

describe('context-react runtime', () => {
  it('reads the provided value and its fields', async () => {
    /** Context handle. */
    const handle = createReactContext<IShop>('shop')
    expect(handle.Context.displayName).toBe('shop')
    /** Read result. */
    const out: IHolder<{ readonly value: IShop; readonly currency: string }> = {}
    await render(
      <handle.Context.Provider value={{ currency: 'EUR', locale: 'de' }}>
        <ContextProbe handle={handle} out={out} error={{}} />
      </handle.Context.Provider>
    )
    expect(out.current).toEqual({ value: { currency: 'EUR', locale: 'de' }, currency: 'EUR' })
  })

  it('falls back to the default value outside a provider', async () => {
    /** Context handle with a default. */
    const handle = createReactContext<IShop>('shop', { currency: 'USD', locale: 'en' })
    /** Read result. */
    const out: IHolder<{ readonly value: IShop; readonly currency: string }> = {}
    await render(<ContextProbe handle={handle} out={out} error={{}} />)
    expect(out.current?.currency).toBe('USD')
  })

  it('throws the coded missing-provider error without a provider or default', async () => {
    /** Context handle without default. */
    const handle = createReactContext<IShop>('cart')
    /** Captured error. */
    const error: IHolder<unknown> = {}
    await render(<ContextProbe handle={handle} out={{}} error={error} />)
    expect(error.current).toBeInstanceOf(Error)
    expect(error.current).toMatchObject({
      source: CONTEXT_REACT_ERROR_SOURCE,
      code: ContextReactErrorCode.CONTEXT_MISSING,
      message: 'context "cart" is missing an ancestor Provider'
    })
  })
})
