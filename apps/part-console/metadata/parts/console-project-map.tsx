/**
 * Read-only console project metadata map (`console-project-map`): renders `GraphicsGraphMap` from
 * `@migaia/part-plugin-graphics` on the project home screen with version, build, and environment
 * constellation points.
 */
import { definePart, type IRootProps } from '@migaia/part-host'
import { GraphicsGraphMap, type IGraphMapData } from '@migaia/part-plugin-graphics'
import { tConsole } from '../messages/console.ts'

/** Props accepted by `ConsoleProjectMap`. */
type IConsoleProjectMapProps = {
  readonly project?: string
  readonly locale?: string
  readonly theme?: string
  readonly graph?: IGraphMapData
} & IRootProps

/** Builds a baseline project constellation graph when server-side graph data is not yet loaded. */
function defaultProjectGraph(project: string): IGraphMapData {
  /** Root project id. */
  const rootId = `project:${project || 'app'}`
  return {
    nodes: [
      { id: rootId, kind: 'project', label: project || 'app' },
      { id: 'page:home', kind: 'page', label: 'home' },
      { id: 'store:main', kind: 'store', label: 'main' },
      { id: 'env:dev', kind: 'resource', label: 'env:dev' },
      { id: 'env:prod', kind: 'resource', label: 'env:prod' }
    ],
    edges: [
      { from: rootId, to: 'page:home', kind: 'contains' },
      { from: 'page:home', to: 'store:main', kind: 'reads' },
      { from: rootId, to: 'env:dev', kind: 'deploys' },
      { from: 'env:dev', to: 'env:prod', kind: 'promotes' }
    ]
  }
}

export default definePart({
  component: 'ConsoleProjectMap',
  props: {
    project: 'string',
    locale: 'string',
    theme: 'string',
    graph: 'object'
  },
  events: []
})

/** Read-only project metadata map panel on the console project home screen. */
export function ConsoleProjectMap(props: IConsoleProjectMapProps) {
  /** Active locale for panel heading. */
  const locale = props.locale === 'en' ? 'en' : 'zh'
  /** Active graph data (server-provided when non-empty, else baseline constellation). */
  const graph =
    props.graph !== undefined && Array.isArray(props.graph.nodes) && props.graph.nodes.length > 0
      ? props.graph
      : defaultProjectGraph(props.project ?? 'app')
  /** Theme mode passed to `GraphicsGraphMap`. */
  const mapTheme = props.theme === 'light' ? 'light' : 'dark'

  return (
    <section
      {...(props.attrs as object)}
      style={props.style}
      className="ts-card"
      data-testid="console-project-map"
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '12px'
        }}
      >
        <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>
          {tConsole(locale, 'project.mapTitle')}
        </h3>
        <span
          className="t-mono t-tabular"
          style={{ fontSize: '12px', color: 'var(--muted-foreground)' }}
        >
          {graph.nodes.length} · {graph.edges.length}
        </span>
      </div>
      <div
        style={{
          height: '300px',
          width: '100%',
          borderRadius: '6px',
          overflow: 'hidden',
          border: '1px solid var(--border)'
        }}
      >
        <GraphicsGraphMap graph={graph} theme={mapTheme} layout="radial" />
      </div>
    </section>
  )
}
