import { describe, expect, it } from 'vitest'
import devtoolsPlugin from '../src/index.ts'

describe('@migaia/part-plugin-devtools', () => {
  it('contributes devOnly root wrapper in dev mode and omits it in production builds', () => {
    /** Minimal project stub. */
    const project = { info: { org: 'acme', project: 'demo' }, config: {} } as never
    /** Dev wrappers. */
    const devWrappers = devtoolsPlugin.getAppRootWrappers?.(project, { dev: true }) ?? []
    expect(devWrappers).toHaveLength(1)
    expect(devWrappers[0].devOnly).toBe(true)
    expect(devWrappers[0].modulePath).toBe('@migaia/part-plugin-devtools')

    /** Production wrappers must be empty. */
    const prodWrappers = devtoolsPlugin.getAppRootWrappers?.(project, { dev: false }) ?? []
    expect(prodWrappers).toEqual([])
  })
})
