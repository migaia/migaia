import { describe, expect, it } from 'vitest'
import reactRouterPlugin from '../src/plugin.ts'

describe('@migaia/part-plugin-router-react-router', () => {
  it('registers the react-router app emitter', () => {
    expect(reactRouterPlugin.name).toBe('router-react-router')
    expect(reactRouterPlugin.routerEmitters?.['react-router']).toBeDefined()
  })
})
