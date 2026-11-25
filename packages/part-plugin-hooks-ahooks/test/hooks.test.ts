import { describe, expect, it } from 'vitest'
import booleanConfig from '../src/hooks/use-boolean.ts'
import debounceConfig from '../src/hooks/use-debounce.ts'
import * as hooks from '../src/index.ts'

describe('@migaia/part-plugin-hooks-ahooks', () => {
  it('exposes ahooks hook units and defineHook configs', () => {
    expect(booleanConfig.kind).toBe('hook')
    expect(debounceConfig.kind).toBe('hook')
    expect(typeof hooks.useBoolean).toBe('function')
    expect(typeof hooks.useDebounce).toBe('function')
  })
})
