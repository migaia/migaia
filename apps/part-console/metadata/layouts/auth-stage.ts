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
    style: {
      position: 'relative',
      display: 'grid',
      gridTemplateColumns: 'minmax(0, 1fr) minmax(440px, 520px)',
      alignItems: 'center',
      width: '100vw',
      height: '100dvh',
      overflow: 'hidden',
      background: 'var(--bg)',
      color: 'var(--text)'
    },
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
        props: { gap: '0' },
        style: {
          position: 'absolute',
          top: '0',
          left: '0',
          bottom: '0',
          width: 'calc(100% - 480px)',
          height: '100%',
          overflow: 'hidden',
          pointerEvents: 'none',
          zIndex: 0
        },
        aria: { hidden: 'true' },
        data: { testid: 'signin-webgl-art' },
        children: [
          {
            id: 'auth-stage-orbital',
            part: 'graphics:orbital-field',
            style: { position: 'absolute', inset: '0', width: '100%', height: '100%' },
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
            style: { position: 'absolute', inset: '0', width: '100%', height: '100%' },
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
