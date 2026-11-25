import { describe, expect, it } from 'vitest'
import tanstackRouterPlugin from '../src/plugin.ts'

describe('@migaia/part-plugin-router-tanstack', () => {
  it('registers the tanstack router app emitter', () => {
    expect(tanstackRouterPlugin.name).toBe('router-tanstack')
    expect(tanstackRouterPlugin.routerEmitters?.tanstack).toBeDefined()
  })
})
