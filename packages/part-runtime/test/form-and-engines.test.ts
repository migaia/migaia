import { describe, expect, it, vi } from 'vitest'
import {
  createJotaiStoreEngine,
  createZustandStoreEngine,
  FormRuntime,
  Store,
  validateForm,
  validateFormAsync,
  type IFormFieldConfig,
  type IJotaiAtomLike,
  type IJotaiFactory,
  type IZustandCreateStore
} from '../src/index.ts'

/** Deferred promise helper for deterministic async validator ordering tests. */
function createDeferred<T>() {
  /** Captured resolver. */
  let resolve!: (value: T) => void
  /** Captured rejecter. */
  let reject!: (reason?: unknown) => void
  /** Controlled promise instance. */
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

/** Mock Zustand vanilla store used to verify custom factory delegation. */
function createMockZustandFactory(onCreate: () => void): IZustandCreateStore {
  return (initializer) => {
    onCreate()
    /** Active listeners. */
    const listeners = new Set<(state: unknown, prev: unknown) => void>()
    /** Backing state holder. */
    const box: { state: unknown } = { state: undefined }
    /** Initialized state. */
    box.state = initializer(
      (partial, replace) => {
        /** Previous snapshot. */
        const prev = box.state
        /** Resolved next value. */
        const resolved =
          typeof partial === 'function' ? (partial as (s: unknown) => unknown)(prev) : partial
        box.state = replace ? resolved : Object.assign({}, prev, resolved)
        if (!Object.is(box.state, prev)) {
          for (const listener of listeners) listener(box.state, prev)
        }
      },
      () => box.state as never
    )
    return {
      getState: () => box.state as never,
      setState: (partial, replace) => {
        /** Previous snapshot. */
        const prev = box.state
        /** Resolved next value. */
        const resolved =
          typeof partial === 'function' ? (partial as (s: unknown) => unknown)(prev) : partial
        box.state = replace ? resolved : Object.assign({}, prev, resolved)
        if (!Object.is(box.state, prev)) {
          for (const listener of listeners) listener(box.state, prev)
        }
      },
      subscribe: (listener) => {
        listeners.add(listener as never)
        return () => listeners.delete(listener as never)
      }
    }
  }
}

/** Mock Jotai factory used to verify custom factory delegation. */
function createMockJotaiFactory(onCreate: () => void): IJotaiFactory {
  return {
    atom: <T>(initialValue: T): IJotaiAtomLike<T> => ({ init: initialValue }),
    createStore: () => {
      onCreate()
      /** Atom value storage. */
      const values = new WeakMap<object, unknown>()
      /** Atom subscriber map. */
      const subs = new WeakMap<object, Set<() => void>>()
      return {
        get: <T>(a: IJotaiAtomLike<T>) => (values.has(a) ? (values.get(a) as T) : (a.init as T)),
        set: <T>(a: IJotaiAtomLike<T>, next: T) => {
          values.set(a, next)
          for (const listener of subs.get(a) ?? []) listener()
        },
        sub: <T>(a: IJotaiAtomLike<T>, listener: () => void) => {
          /** Existing listener set. */
          let set = subs.get(a)
          if (!set) {
            set = new Set()
            subs.set(a, set)
          }
          set.add(listener)
          return () => set.delete(listener)
        }
      }
    }
  }
}

describe('@migaia/part-runtime interchangeable Store engines (builtin vs zustand vs jotai)', () => {
  it('behaves identically across builtin, zustand, and jotai store engines', () => {
    /** Shared initial state shape. */
    const initial = {
      count: 0,
      theme: 'light',
      nested: { title: 'a', extra: 'remove-me' } as Record<string, unknown>,
      items: ['x']
    }

    /** Stores under test for all three engines. */
    const stores = [
      new Store(initial),
      new Store(initial, { engine: createZustandStoreEngine(initial) }),
      new Store(initial, { engine: createJotaiStoreEngine(initial) })
    ]

    for (const store of stores) {
      /** Notification spy. */
      const spy = vi.fn()
      /** Unsubscribe handle. */
      const off = store.subscribe(spy)

      store.setField('count', 1)
      store.setField('count', 1) // Object.is no-op
      expect(spy).toHaveBeenCalledTimes(1)
      expect(store.get().count).toBe(1)

      store.update((s) => ({ ...s, theme: 'dark' }))
      expect(spy).toHaveBeenCalledTimes(2)
      expect(store.get().theme).toBe('dark')

      store.patch([
        { op: 'set', path: ['nested', 'title'], value: 'b' },
        { op: 'delete', path: ['nested', 'extra'] },
        { op: 'push', path: ['items'], item: 'y' }
      ])
      expect(spy).toHaveBeenCalledTimes(3)
      expect(store.get()).toEqual({
        count: 1,
        theme: 'dark',
        nested: { title: 'b' },
        items: ['x', 'y']
      })

      store.reset()
      expect(spy).toHaveBeenCalledTimes(4)
      expect(store.get()).toEqual(initial)

      off()
      store.setField('count', 99)
      expect(spy).toHaveBeenCalledTimes(4)
    }
  })

  it('delegates cleanly to external zustand and jotai factories when provided', () => {
    /** Tracks zustand factory invocation. */
    let zustandCalled = false
    /** Custom zustand/vanilla-compatible factory. */
    const mockZustandFactory = createMockZustandFactory(() => {
      zustandCalled = true
    })

    /** Store using custom Zustand factory. */
    const zStore = new Store(
      { mode: 'grid' },
      { engine: createZustandStoreEngine({ mode: 'grid' }, mockZustandFactory) }
    )
    expect(zustandCalled).toBe(true)
    /** Zustand spy. */
    const zSpy = vi.fn()
    zStore.subscribe(zSpy)
    zStore.setField('mode', 'split')
    expect(zStore.get().mode).toBe('split')
    expect(zSpy).toHaveBeenCalledTimes(1)

    /** Tracks jotai factory invocation. */
    let jotaiCalled = false
    /** Custom jotai-compatible factory. */
    const mockJotaiFactory = createMockJotaiFactory(() => {
      jotaiCalled = true
    })

    /** Store using custom Jotai factory. */
    const jStore = new Store(
      { mode: 'grid' },
      { engine: createJotaiStoreEngine({ mode: 'grid' }, mockJotaiFactory) }
    )
    expect(jotaiCalled).toBe(true)
    /** Jotai spy. */
    const jSpy = vi.fn()
    jStore.subscribe(jSpy)
    jStore.setField('mode', 'list')
    expect(jStore.get().mode).toBe('list')
    expect(jSpy).toHaveBeenCalledTimes(1)
  })
})

describe('@migaia/part-runtime FormRuntime & validateForm', () => {
  it('evaluates sync rules (required, minLength, maxLength, min, max, pattern, matchField) and conditional visibility', () => {
    /** Form field schema covering all built-in sync rules. */
    const fields: readonly IFormFieldConfig[] = [
      {
        name: 'email',
        label: 'Email',
        rules: {
          required: 'Email is required',
          pattern: { value: '^[^@]+@[^@]+\\.[^@]+$', message: 'Invalid email' }
        }
      },
      {
        name: 'password',
        rules: { required: true, minLength: 6, maxLength: 20 }
      },
      {
        name: 'confirmPassword',
        rules: { matchField: { field: 'password', message: 'Passwords must match' } }
      },
      {
        name: 'age',
        rules: { min: 18, max: 120 }
      },
      {
        name: 'enableWebhook',
        defaultValue: false
      },
      {
        name: 'webhookUrl',
        when: { field: 'enableWebhook', equals: true },
        rules: { required: 'Webhook URL required', pattern: '^https://' }
      }
    ]

    /** Invalid payload with hidden conditional field omitted. */
    const invalid = validateForm(fields, {
      email: 'bad-email',
      password: '123',
      confirmPassword: '456',
      age: 12,
      enableWebhook: false,
      webhookUrl: ''
    })
    expect(invalid.valid).toBe(false)
    expect(invalid.errors.email).toBe('Invalid email')
    expect(invalid.errors.password).toBeTruthy()
    expect(invalid.errors.confirmPassword).toBe('Passwords must match')
    expect(invalid.errors.age).toBeTruthy()
    expect(invalid.errors.webhookUrl).toBeUndefined()
    expect(invalid.visibleFields).not.toContain('webhookUrl')

    /** Valid payload when conditional field is hidden. */
    const validHidden = validateForm(fields, {
      email: 'dev@acme.io',
      password: 'secret-password',
      confirmPassword: 'secret-password',
      age: 28,
      enableWebhook: false,
      webhookUrl: ''
    })
    expect(validHidden.valid).toBe(true)
    expect(validHidden.errors).toEqual({})

    /** Showing conditional field activates its validation rules. */
    const invalidShown = validateForm(fields, {
      email: 'dev@acme.io',
      password: 'secret-password',
      confirmPassword: 'secret-password',
      age: 28,
      enableWebhook: true,
      webhookUrl: 'http://insecure.local'
    })
    expect(invalidShown.valid).toBe(false)
    expect(invalidShown.visibleFields).toContain('webhookUrl')
    expect(invalidShown.errors.webhookUrl).toBeTruthy()
  })

  it('supports dynamic field add/remove/reorder, touched state, and submit gating', async () => {
    /** Live FormRuntime instance. */
    const form = new FormRuntime({
      fields: [
        { name: 'projectId', defaultValue: '', rules: { required: 'Project ID required' } },
        { name: 'owner', defaultValue: 'alice', rules: { required: true } }
      ]
    })

    /** Subscriber counter. */
    const spy = vi.fn()
    form.subscribe(spy)

    expect(form.get().isValid).toBe(false)
    /** Submit handler spy. */
    const onValid = vi.fn()
    /** Blocked submit attempt while invalid. */
    const firstSubmit = await form.submit(onValid)
    expect(firstSubmit).toBe(false)
    expect(onValid).not.toHaveBeenCalled()
    expect(form.get().touched.projectId).toBe(true)
    expect(form.get().errors.projectId).toBe('Project ID required')

    // Dynamic field add
    form.addField({
      name: 'invite_0',
      defaultValue: '',
      rules: { required: 'Invite email required', pattern: '@' }
    })
    expect(form.get().fields.map((f) => f.name)).toEqual(['projectId', 'owner', 'invite_0'])

    // Reorder fields
    form.reorderField(2, 0)
    expect(form.get().fields.map((f) => f.name)).toEqual(['invite_0', 'projectId', 'owner'])

    // Fix projectId, still blocked by invite_0
    form.setValue('projectId', 'proj-1')
    expect(await form.submit(onValid)).toBe(false)
    expect(onValid).not.toHaveBeenCalled()

    // Remove dynamic field -> form becomes valid and submit succeeds
    form.removeField('invite_0')
    expect(form.get().fields.map((f) => f.name)).toEqual(['projectId', 'owner'])
    expect(form.get().isValid).toBe(true)

    /** Passing submit attempt. */
    const okSubmit = await form.submit(onValid)
    expect(okSubmit).toBe(true)
    expect(onValid).toHaveBeenCalledWith({ projectId: 'proj-1', owner: 'alice' })
    expect(spy).toHaveBeenCalled()
  })

  it('cancels stale async validator runs and supports validateFormAsync', async () => {
    /** First slow async check (will become stale). */
    const first = createDeferred<string | undefined>()
    /** Second fast async check (latest value). */
    const second = createDeferred<string | undefined>()
    /** Captured abort signals per run. */
    const signals: AbortSignal[] = []
    /** Invocation counter. */
    let calls = 0

    /** Form with async uniqueness validator. */
    const form = new FormRuntime({
      fields: [
        {
          name: 'slug',
          defaultValue: '',
          rules: {
            required: true,
            validate: (_value, _values, ctx) => {
              signals.push(ctx.signal)
              calls += 1
              return calls === 1 ? first.promise : second.promise
            }
          }
        }
      ]
    })

    // Trigger first async check, then supersede it with second value
    form.setValue('slug', 'taken-slug')
    expect(signals).toHaveLength(1)
    expect(signals[0].aborted).toBe(false)

    form.setValue('slug', 'free-slug')
    expect(signals).toHaveLength(2)
    expect(signals[0].aborted).toBe(true)
    expect(signals[1].aborted).toBe(false)

    // Latest check resolves as valid first
    second.resolve(undefined)
    await Promise.resolve()
    await Promise.resolve()
    expect(form.get().errors.slug).toBeUndefined()
    expect(form.get().isValid).toBe(true)

    // Stale first check resolves late with an error — MUST be ignored!
    first.resolve('Slug already taken')
    await Promise.resolve()
    await Promise.resolve()
    expect(form.get().errors.slug).toBeUndefined()
    expect(form.get().isValid).toBe(true)

    /** Standalone async validation check. */
    const asyncRes = await validateFormAsync(
      [
        {
          name: 'code',
          rules: {
            validate: async (v) => (v === 'BAD' ? 'Rejected asynchronously' : undefined)
          }
        }
      ],
      { code: 'BAD' }
    )
    expect(asyncRes.valid).toBe(false)
    expect(asyncRes.errors.code).toBe('Rejected asynchronously')
  })

  it('blocks submit when a field mutates mid-submit to an async-invalid value and cancels stale async on addField replace', async () => {
    /** Deferred for the initial submit check. */
    const firstCheck = createDeferred<string | undefined>()
    /** Deferred for the superseding mid-submit mutation check. */
    const secondCheck = createDeferred<string | undefined>()
    /** Validation call count. */
    let count = 0

    /** Form with async validator on `slug`. */
    const form = new FormRuntime({
      fields: [
        {
          name: 'slug',
          defaultValue: 'ok-slug',
          rules: {
            required: true,
            validate: (_v, _vals, ctx) => {
              count += 1
              /** Active deferred for this run. */
              const d = count === 1 ? firstCheck : secondCheck
              ctx.signal.addEventListener('abort', () => d.resolve(undefined), { once: true })
              return d.promise
            }
          }
        }
      ]
    })

    /** Submit callback spy that must NOT run when superseded by an async-invalid value. */
    const onValid = vi.fn()
    /** In-flight submit promise. */
    const submitPromise = form.submit(onValid)
    expect(count).toBe(1)

    // Mutate mid-submit: cancels run 1 (which resolves early) and starts run 2
    form.setValue('slug', 'taken-slug')
    expect(count).toBe(2)

    // Resolve run 2 asynchronously with an error
    secondCheck.resolve('Slug already taken')
    expect(await submitPromise).toBe(false)
    expect(onValid).not.toHaveBeenCalled()
    expect(form.get().errors.slug).toBe('Slug already taken')
    expect(form.get().isValid).toBe(false)

    // Replacing a field via addField cancels any in-flight async validator from the old config
    /** Deferred for old field validator. */
    const staleOld = createDeferred<string | undefined>()
    /** Captured abort signal from old validator. */
    let oldSignal: AbortSignal | undefined
    /** Form testing addField replacement cancellation. */
    const form2 = new FormRuntime({
      fields: [
        {
          name: 'email',
          defaultValue: 'a@b.io',
          rules: {
            validate: (_v, _vals, ctx) => {
              oldSignal = ctx.signal
              return staleOld.promise
            }
          }
        }
      ]
    })
    void form2.validateField('email')
    expect(oldSignal?.aborted).toBe(false)
    form2.addField({ name: 'email', defaultValue: 'a@b.io', rules: { required: true } })
    expect(oldSignal?.aborted).toBe(true)
    staleOld.resolve('Stale error from replaced config')
    await Promise.resolve()
    await Promise.resolve()
    expect(form2.get().errors.email).toBeUndefined()
    expect(form2.get().isValid).toBe(true)
  })
})
