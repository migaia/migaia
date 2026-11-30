/**
 * Shared immersive 3D orbital auth layout (`layouts/auth-stage.ts`) expressed purely as a metadata
 * node tree via `defineLayout`.
 */
import { defineLayout } from '@migaia/part-host'

export default defineLayout({
  slots: {
    content: { required: true, description: 'Centered frameless auth region floating in 3D space.' }
  },
  aria: { role: 'main' },
  data: { layout: 'auth-stage' },
  className: 'auth-stage',
  document: {
    html: {
      data: { surface: 'auth' }
    },
    head: {
      data: { layout: 'auth-stage' }
    }
  },
  root: {
    id: 'auth-stage-root',
    part: 'shadcn:stack',
    props: { align: 'center', justify: 'center', gap: '0' },
    on: {
      pointerMove: {
        steps: [
          { set: { store: 'ui', select: 'pointerX' }, value: { $event: 'pointerX' } },
          { set: { store: 'ui', select: 'pointerY' }, value: { $event: 'pointerY' } }
        ]
      }
    },
    children: [
      {
        id: 'auth-stage-backdrop',
        part: 'shadcn:stack',
        className: 'auth-backdrop',
        props: { gap: '0' },
        aria: { hidden: 'true' },
        data: { testid: 'signin-webgl-art' },
        children: [
          {
            id: 'auth-stage-orbital',
            part: 'graphics:orbital-field',
            className: 'auth-layer-fill',
            props: {
              starCount: 1600,
              orbitCount: 11,
              speed: 0.9,
              parallax: 1.35,
              focusOffsetX: 0,
              focusOffsetY: 0,
              testId: 'auth-orbital-field'
            },
            bind: {
              pointerX: { store: 'ui', select: 'pointerX' },
              pointerY: { store: 'ui', select: 'pointerY' }
            }
          },
          {
            id: 'auth-stage-vignette',
            part: 'graphics:vignette',
            className: 'auth-layer-fill',
            props: {
              strength: 0.42,
              radius: 0.84,
              height: 1080,
              testId: 'auth-vignette'
            }
          }
        ]
      },
      {
        id: 'auth-stage-content-slot',
        slot: 'content'
      }
    ]
  }
})
