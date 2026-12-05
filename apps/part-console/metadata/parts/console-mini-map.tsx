/** Deterministic miniature SVG star-map thumbnail (`console-mini-map`) for Workspace project cards. */
import { definePart } from '@migaia/part-host'

/** Props accepted by `ConsoleMiniMap`. */
export type IMiniMapProps = {
  readonly seed?: string
  readonly ariaLabel?: string
  readonly className?: string
}

export default definePart({
  component: 'ConsoleMiniMap',
  escape: {
    reason: 'draws an SVG star map whose points are hashed from the project id',
    kind: 'native-render'
  },
  props: { seed: 'string', ariaLabel: 'string' }
})

/** Pure deterministic mini star-map SVG leaf derived from the project identifier. */
export function ConsoleMiniMap(p: IMiniMapProps) {
  const raw = p.seed ?? 'p'
  let hash = 2166136261
  for (let i = 0; i < raw.length; i += 1) hash = Math.imul(hash ^ raw.charCodeAt(i), 16777619)
  const pts = [0, 1, 2, 3, 4, 5, 6].map((idx) => {
    const h = Math.abs(Math.imul(hash ^ (idx * 2654435761), 1597334677))
    return { x: 18 + (h % 164), y: 12 + ((h >>> 8) % 52), r: idx === 0 ? 3.5 : 2 + (idx % 2) }
  })
  return (
    <svg
      viewBox="0 0 200 76"
      width="100%"
      height="76"
      role="img"
      aria-label={p.ariaLabel ?? raw}
      className={p.className}
    >
      {pts.slice(1).map((pt, i) => (
        <line
          key={i}
          x1={pts[0]!.x}
          y1={pts[0]!.y}
          x2={pt.x}
          y2={pt.y}
          stroke="currentColor"
          strokeOpacity={0.28}
          strokeWidth={1}
        />
      ))}
      {pts.map((pt, i) => (
        <circle
          key={i}
          cx={pt.x}
          cy={pt.y}
          r={pt.r}
          fill="currentColor"
          fillOpacity={i === 0 ? 0.95 : 0.55}
        />
      ))}
    </svg>
  )
}
