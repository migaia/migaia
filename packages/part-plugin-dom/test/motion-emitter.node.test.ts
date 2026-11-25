import { describe, expect, it } from 'vitest'
import {
  Imports,
  SelectorRegistry,
  type INodeEmitState,
  type IPageEmitCtx
} from '@migaia/part-host/emit'
import { MotionErrorCode, motionLayerEmitter } from '../src/motion/index.ts'

describe('@migaia/part-plugin-dom/motion', () => {
  it('emits WAAPI by default, GSAP only on opt-in, and throws coded errors on invalid specs', () => {
    /** Minimal emission state stub. */
    const makeState = (): INodeEmitState => ({
      name: 'Node_card',
      inTemplate: false,
      parentFree: false,
      hoisted: [],
      lines: [],
      props: [],
      nodeStoreVars: new Map(),
      nodeContextVars: new Map(),
      extraAttrs: new Map(),
      needT: false,
      needsObserverRef: false,
      needsMountedRef: false
    })

    /** Default WAAPI imports collector. */
    const waapiImports = new Imports()
    /** Default WAAPI emit context. */
    const waapiCtx = {
      file: '/tmp/pages/home.tsx',
      wiringFile: '/tmp/wiring.ts',
      imports: waapiImports,
      selectors: new SelectorRegistry(),
      dev: true,
      pageStores: new Set<string>(),
      layerEmitters: [],
      formStack: []
    } as unknown as IPageEmitCtx

    /** WAAPI node state. */
    const waapiState = makeState()
    motionLayerEmitter.emit?.(
      waapiCtx,
      waapiState,
      { id: 'card', part: 'box', motion: { preset: 'fade', trigger: 'enter' } } as never,
      {} as never
    )
    expect(waapiImports.print()).toContain('@migaia/part-plugin-dom/motion/waapi')
    expect(waapiImports.print()).not.toContain('gsap')

    /** Opt-in GSAP imports collector. */
    const gsapImports = new Imports()
    /** Opt-in GSAP emit context. */
    const gsapCtx = { ...waapiCtx, imports: gsapImports } as unknown as IPageEmitCtx
    motionLayerEmitter.emit?.(
      gsapCtx,
      makeState(),
      { id: 'card', part: 'box', motion: { engine: 'gsap', preset: 'scale' } } as never,
      {} as never
    )
    expect(gsapImports.print()).toContain('@migaia/part-plugin-dom/motion/gsap')

    /** Invalid engine throws coded `part.motion` error. */
    let caught: unknown
    try {
      motionLayerEmitter.emit?.(
        waapiCtx,
        makeState(),
        { id: 'card', part: 'box', motion: { engine: 'invalid' } } as never,
        {} as never
      )
    } catch (error) {
      caught = error
    }
    expect((caught as { readonly code?: string })?.code).toBe(MotionErrorCode.INVALID_ENGINE)
  })
})
