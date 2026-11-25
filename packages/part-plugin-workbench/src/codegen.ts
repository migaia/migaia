/**
 * `@migaia/part-plugin-workbench/codegen`: Configurable `@migaia/part-host/sdk` plugin registering
 * material-management console & workbench primitives (`workbench:*`), strictly separated from
 * page-authoring studio primitives (`studio:*`) and UI libraries (`shadcn:*`).
 */
import {
  definePartLibraryPlugin,
  type IPartHostPlugin,
  type IPluginUnitDefinition
} from '@migaia/part-host/sdk'

/** Options accepted by `workbenchCodegenPlugin(options)`. */
export type IWorkbenchCodegenPluginOptions = {
  /** Transport mode for `workbench:command-transport` (default: `'fetch'`). */
  readonly transport?: 'fetch' | 'xhr'
  /** Optional extra workbench-domain definitions. */
  readonly extraDefinitions?: readonly IPluginUnitDefinition[]
}

/** Creates a configurable workbench / material-management console plugin (`workbench:*`). */
export function workbenchCodegenPlugin(
  options: IWorkbenchCodegenPluginOptions = {}
): IPartHostPlugin {
  /** Transport protocol for the catalog command resource. */
  const transport = options.transport ?? 'fetch'
  return definePartLibraryPlugin({
    name: 'part-workbench',
    definitions: [
      {
        id: 'workbench:command-bar',
        kind: 'part',
        moduleSpecifier: '@migaia/part-plugin-workbench',
        config: {
          kind: 'part',
          library: 'workbench',
          component: 'WorkbenchCommandBar',
          props: { tenant: 'string', workspace: 'string', project: 'string', commands: 'array' },
          events: ['runCommand', 'switchScope']
        }
      },
      {
        id: 'workbench:library-browser',
        kind: 'part',
        moduleSpecifier: '@migaia/part-plugin-workbench',
        config: {
          kind: 'part',
          library: 'workbench',
          component: 'WorkbenchLibraryBrowser',
          props: {
            libraries: 'array',
            selectedLibrary: 'string',
            query: 'string',
            materials: 'array'
          },
          events: ['selectLibrary', 'selectMaterial', 'createMaterial']
        }
      },
      {
        id: 'workbench:audit-table',
        kind: 'part',
        moduleSpecifier: '@migaia/part-plugin-workbench',
        config: {
          kind: 'part',
          library: 'workbench',
          component: 'WorkbenchAuditTable',
          props: { entries: 'array', cursor: 'string', loading: 'boolean' },
          events: ['loadMore', 'inspectEntry']
        }
      },
      {
        id: 'workbench:release-pipeline',
        kind: 'part',
        moduleSpecifier: '@migaia/part-plugin-workbench',
        config: {
          kind: 'part',
          library: 'workbench',
          component: 'WorkbenchReleasePipeline',
          props: { channels: 'array', activeSnapshot: 'string' },
          events: ['promote', 'rollback']
        }
      },
      {
        id: 'workbench:member-list',
        kind: 'part',
        moduleSpecifier: '@migaia/part-plugin-workbench',
        config: {
          kind: 'part',
          library: 'workbench',
          component: 'WorkbenchMemberList',
          props: { members: 'array', roles: 'array' },
          events: ['invite', 'changeRole', 'remove']
        }
      },
      {
        id: 'workbench:session',
        kind: 'store',
        moduleSpecifier: '@migaia/part-plugin-workbench',
        config: { kind: 'store', initial: 'initialWorkbenchSession', scope: 'app' }
      },
      {
        id: 'workbench:command-transport',
        kind: 'resource',
        moduleSpecifier: '@migaia/part-plugin-workbench',
        config: {
          kind: 'resource',
          operations: { command: 'runWorkbenchCommand' },
          transport
        }
      },
      {
        id: 'workbench:session-context',
        kind: 'context',
        moduleSpecifier: '@migaia/part-plugin-workbench',
        config: {
          kind: 'context',
          fields: {
            tenant: { store: 'workbench:session', select: 'tenant' },
            workspace: { store: 'workbench:session', select: 'workspace' },
            principal: { store: 'workbench:session', select: 'principal' }
          },
          dynamic: true
        }
      },
      ...(options.extraDefinitions ?? [])
    ]
  })
}
