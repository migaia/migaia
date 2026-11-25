/**
 * Pure React runtime components exported by `@migaia/part-plugin-workbench` for generated TSX code:
 * `WorkbenchCommandBar`, `WorkbenchLibraryBrowser`, `WorkbenchAuditTable`,
 * `WorkbenchReleasePipeline`, and `WorkbenchMemberList`. Depends exclusively on `react` with zero
 * blueprint interpreter or `@migaia/part-host` imports.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'

/** Safe HTML/ARIA/data attributes forwarded onto a workbench root element. */
export type IWorkbenchAttrs = Readonly<Record<string, unknown>>

/** Common layout/accessibility props accepted by every workbench component. */
export type IWorkbenchBaseProps = {
  /** Optional nested child content. */
  readonly children?: ReactNode
  /** Optional CSS class names applied to the root element. */
  readonly className?: string
  /** Optional inline styles merged onto the root element. */
  readonly style?: CSSProperties
  /** Optional `aria-*` and `data-*` attributes emitted by codegen. */
  readonly attrs?: IWorkbenchAttrs
}

/** Command action entry displayed inside `WorkbenchCommandBar`. */
export type IWorkbenchCommandItem = {
  /** Stable command identifier. */
  readonly id: string
  /** Human-readable button label. */
  readonly label?: string
  /** Optional disabled state. */
  readonly disabled?: boolean
}

/** Payload emitted by `WorkbenchCommandBar` `onRunCommand`. */
export type IWorkbenchRunCommandEvent = {
  /** Executed command id. */
  readonly id: string
  /** Display label of the executed command. */
  readonly label: string
  /** Active tenant scope at invocation time. */
  readonly tenant: string
  /** Active workspace scope at invocation time. */
  readonly workspace: string
  /** Active project scope at invocation time. */
  readonly project: string
}

/** Payload emitted by `WorkbenchCommandBar` `onSwitchScope`. */
export type IWorkbenchSwitchScopeEvent = {
  /** Selected tenant slug. */
  readonly tenant: string
  /** Selected workspace slug. */
  readonly workspace: string
  /** Selected project slug. */
  readonly project: string
}

/** Props for `WorkbenchCommandBar` (`workbench:command-bar`). */
export type IWorkbenchCommandBarProps = IWorkbenchBaseProps & {
  /** Current tenant scope value. */
  readonly tenant?: unknown
  /** Current workspace scope value. */
  readonly workspace?: unknown
  /** Current project scope value. */
  readonly project?: unknown
  /** Available command list (`string | IWorkbenchCommandItem`). */
  readonly commands?: unknown
  /** Invoked when a command button is triggered. */
  readonly onRunCommand?: (detail: IWorkbenchRunCommandEvent) => void | Promise<void>
  /** Invoked when scope fields are applied. */
  readonly onSwitchScope?: (detail: IWorkbenchSwitchScopeEvent) => void | Promise<void>
}

/** Library descriptor item displayed in `WorkbenchLibraryBrowser`. */
export type IWorkbenchLibraryItem = {
  /** Unique library id (e.g. `'shadcn'`). */
  readonly id: string
  /** Display name for the library. */
  readonly label?: string
}

/** Material descriptor item displayed in `WorkbenchLibraryBrowser`. */
export type IWorkbenchMaterialItem = {
  /** Unique material id (e.g. `'shadcn:button'`). */
  readonly id: string
  /** Display title for the material. */
  readonly label?: string
  /** Owning library namespace. */
  readonly library?: string
  /** Optional summary text. */
  readonly description?: string
}

/** Payload emitted by `WorkbenchLibraryBrowser` `onSelectLibrary`. */
export type IWorkbenchSelectLibraryEvent = {
  /** Selected library identifier. */
  readonly libraryId: string
  /** Normalized library record. */
  readonly library: IWorkbenchLibraryItem
}

/** Payload emitted by `WorkbenchLibraryBrowser` `onSelectMaterial`. */
export type IWorkbenchSelectMaterialEvent = {
  /** Selected material identifier. */
  readonly materialId: string
  /** Normalized material record. */
  readonly material: IWorkbenchMaterialItem
}

/** Payload emitted by `WorkbenchLibraryBrowser` `onCreateMaterial`. */
export type IWorkbenchCreateMaterialEvent = {
  /** Active library id context for the new material. */
  readonly libraryId: string
  /** Current search query text. */
  readonly query: string
}

/** Props for `WorkbenchLibraryBrowser` (`workbench:library-browser`). */
export type IWorkbenchLibraryBrowserProps = IWorkbenchBaseProps & {
  /** Available libraries list or resource snapshot. */
  readonly libraries?: unknown
  /** Currently selected library id. */
  readonly selectedLibrary?: unknown
  /** Search filter query text. */
  readonly query?: unknown
  /** Materials list or resource snapshot. */
  readonly materials?: unknown
  /** Invoked when a library item is selected. */
  readonly onSelectLibrary?: (detail: IWorkbenchSelectLibraryEvent) => void | Promise<void>
  /** Invoked when a material item is selected. */
  readonly onSelectMaterial?: (detail: IWorkbenchSelectMaterialEvent) => void | Promise<void>
  /** Invoked when the create-material action is clicked. */
  readonly onCreateMaterial?: (detail: IWorkbenchCreateMaterialEvent) => void | Promise<void>
}

/** Audit log record displayed in `WorkbenchAuditTable`. */
export type IWorkbenchAuditEntry = {
  /** Unique audit entry identifier. */
  readonly id: string
  /** ISO timestamp or formatted time string. */
  readonly timestamp?: string
  /** Principal who performed the action. */
  readonly actor?: string
  /** Action verb or command name. */
  readonly action?: string
  /** Affected entity identifier. */
  readonly target?: string
  /** Outcome status text. */
  readonly status?: string
  /** Optional raw record fields. */
  readonly raw?: Readonly<Record<string, unknown>>
}

/** Payload emitted by `WorkbenchAuditTable` `onLoadMore`. */
export type IWorkbenchLoadMoreEvent = {
  /** Pagination cursor for the next page. */
  readonly cursor: string
}

/** Payload emitted by `WorkbenchAuditTable` `onInspectEntry`. */
export type IWorkbenchInspectEntryEvent = {
  /** Inspected audit entry id. */
  readonly entryId: string
  /** Normalized audit entry object. */
  readonly entry: IWorkbenchAuditEntry
}

/** Props for `WorkbenchAuditTable` (`workbench:audit-table`). */
export type IWorkbenchAuditTableProps = IWorkbenchBaseProps & {
  /** Audit entries array or resource snapshot. */
  readonly entries?: unknown
  /** Next-page pagination cursor. */
  readonly cursor?: unknown
  /** Explicit loading indicator flag. */
  readonly loading?: unknown
  /** Invoked when loading the next audit page. */
  readonly onLoadMore?: (detail: IWorkbenchLoadMoreEvent) => void | Promise<void>
  /** Invoked when inspecting one audit entry row. */
  readonly onInspectEntry?: (detail: IWorkbenchInspectEntryEvent) => void | Promise<void>
}

/** Release channel entry displayed in `WorkbenchReleasePipeline`. */
export type IWorkbenchReleaseChannel = {
  /** Unique channel id (e.g. `'staging'`, `'prod'`). */
  readonly id: string
  /** Display channel name. */
  readonly name?: string
  /** Active snapshot id currently deployed on the channel. */
  readonly snapshot?: string
  /** Health/deployment status label. */
  readonly status?: string
}

/** Payload emitted by `WorkbenchReleasePipeline` `onPromote` and `onRollback`. */
export type IWorkbenchReleaseActionEvent = {
  /** Target channel id. */
  readonly channelId: string
  /** Normalized channel record. */
  readonly channel: IWorkbenchReleaseChannel
  /** Active snapshot selected in the pipeline. */
  readonly activeSnapshot: string
}

/** Props for `WorkbenchReleasePipeline` (`workbench:release-pipeline`). */
export type IWorkbenchReleasePipelineProps = IWorkbenchBaseProps & {
  /** Release channels array or resource snapshot. */
  readonly channels?: unknown
  /** Currently active snapshot identifier. */
  readonly activeSnapshot?: unknown
  /** Invoked when promoting to a channel. */
  readonly onPromote?: (detail: IWorkbenchReleaseActionEvent) => void | Promise<void>
  /** Invoked when rolling back a channel. */
  readonly onRollback?: (detail: IWorkbenchReleaseActionEvent) => void | Promise<void>
}

/** Member item displayed in `WorkbenchMemberList`. */
export type IWorkbenchMemberItem = {
  /** Unique member identifier. */
  readonly id: string
  /** Member email address. */
  readonly email: string
  /** Optional display name. */
  readonly name?: string
  /** Current assigned role id. */
  readonly role: string
}

/** Payload emitted by `WorkbenchMemberList` `onInvite`. */
export type IWorkbenchInviteMemberEvent = {
  /** Invitee email address. */
  readonly email: string
  /** Selected initial role id. */
  readonly role: string
}

/** Payload emitted by `WorkbenchMemberList` `onChangeRole`. */
export type IWorkbenchChangeRoleEvent = {
  /** Target member identifier. */
  readonly memberId: string
  /** Normalized member record. */
  readonly member: IWorkbenchMemberItem
  /** Newly selected role id. */
  readonly role: string
}

/** Payload emitted by `WorkbenchMemberList` `onRemove`. */
export type IWorkbenchRemoveMemberEvent = {
  /** Target member identifier. */
  readonly memberId: string
  /** Normalized member record. */
  readonly member: IWorkbenchMemberItem
}

/** Props for `WorkbenchMemberList` (`workbench:member-list`). */
export type IWorkbenchMemberListProps = IWorkbenchBaseProps & {
  /** Members array or resource snapshot. */
  readonly members?: unknown
  /** Allowed roles list (defaults to `['owner', 'admin', 'editor', 'viewer']`). */
  readonly roles?: unknown
  /** Invoked when inviting a member. */
  readonly onInvite?: (detail: IWorkbenchInviteMemberEvent) => void | Promise<void>
  /** Invoked when changing a member's role. */
  readonly onChangeRole?: (detail: IWorkbenchChangeRoleEvent) => void | Promise<void>
  /** Invoked when removing a member. */
  readonly onRemove?: (detail: IWorkbenchRemoveMemberEvent) => void | Promise<void>
}

/** Extracted collection and status view from an array or `IResourceSnapshot` prop. */
type IResolvedCollection = {
  /** Extracted raw list items. */
  readonly items: readonly unknown[]
  /** Whether a bound resource snapshot is loading. */
  readonly loading: boolean
  /** Error message if a bound resource snapshot failed. */
  readonly error?: string
}

/** Default roles available when `WorkbenchMemberList` receives no `roles` prop. */
const DEFAULT_ROLES: readonly string[] = ['owner', 'admin', 'editor', 'viewer']

/** Extracts safe `aria-*`, `data-*`, `id`, `role`, and `title` DOM attributes in O(n). */
function pickDomAttrs(
  attrs: IWorkbenchAttrs | undefined
): Record<string, string | number | boolean> {
  if (!attrs) return {}
  /** Filtered DOM-safe attribute map. */
  const out: Record<string, string | number | boolean> = {}
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null) continue
    if (
      key.startsWith('aria-') ||
      key.startsWith('data-') ||
      key === 'id' ||
      key === 'role' ||
      key === 'title'
    ) {
      out[key] =
        typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
          ? value
          : String(value)
    }
  }
  return out
}

/** Coerces an unknown bound prop value to a string (empty when undefined/null). */
function asText(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return ''
}

/** Unwraps either a direct array or a `@migaia/part-runtime` resource snapshot into a list. */
function resolveCollection(value: unknown, envelopeKeys: readonly string[]): IResolvedCollection {
  if (Array.isArray(value)) return { items: value, loading: false }
  if (value !== null && typeof value === 'object') {
    /** Candidate snapshot or envelope record. */
    const rec = value as Record<string, unknown>
    /** Resource snapshot status when present. */
    const status = typeof rec.status === 'string' ? rec.status : undefined
    /** Resource snapshot error message when present. */
    const error = typeof rec.error === 'string' ? rec.error : undefined
    /** Inner data payload or object itself. */
    const payload = 'data' in rec ? rec.data : rec
    if (Array.isArray(payload)) {
      return { items: payload, loading: status === 'loading', error }
    }
    if (payload !== null && typeof payload === 'object') {
      /** Nested envelope record checked against known list field names. */
      const payloadRec = payload as Record<string, unknown>
      for (const key of envelopeKeys) {
        if (Array.isArray(payloadRec[key])) {
          return {
            items: payloadRec[key] as readonly unknown[],
            loading: status === 'loading',
            error
          }
        }
      }
    }
    return { items: [], loading: status === 'loading', error }
  }
  return { items: [], loading: false }
}

/** Normalizes raw command entries into `IWorkbenchCommandItem` records in O(n). */
function normalizeCommands(raw: unknown): readonly IWorkbenchCommandItem[] {
  /** Resolved list wrapper. */
  const { items } = resolveCollection(raw, ['commands', 'items'])
  /** Normalized output list. */
  const out: IWorkbenchCommandItem[] = []
  for (let i = 0; i < items.length; i += 1) {
    /** Current raw entry. */
    const item = items[i]
    if (typeof item === 'string') {
      out.push({ id: item, label: item })
    } else if (item !== null && typeof item === 'object') {
      /** Command object record. */
      const rec = item as Record<string, unknown>
      /** Resolved command identifier. */
      const id = asText(rec.id ?? rec.name) || `cmd-${i}`
      out.push({
        id,
        label: asText(rec.label ?? rec.title) || id,
        disabled: Boolean(rec.disabled)
      })
    }
  }
  return out
}

/** Normalizes raw library entries into `IWorkbenchLibraryItem` records in O(n). */
function normalizeLibraries(raw: unknown): readonly IWorkbenchLibraryItem[] {
  /** Resolved list wrapper. */
  const { items } = resolveCollection(raw, ['libraries', 'items'])
  /** Normalized library list. */
  const out: IWorkbenchLibraryItem[] = []
  for (let i = 0; i < items.length; i += 1) {
    /** Current raw entry. */
    const item = items[i]
    if (typeof item === 'string') {
      out.push({ id: item, label: item })
    } else if (item !== null && typeof item === 'object') {
      /** Library record. */
      const rec = item as Record<string, unknown>
      /** Resolved library identifier. */
      const id = asText(rec.id ?? rec.name) || `lib-${i}`
      out.push({ id, label: asText(rec.label ?? rec.title ?? rec.name) || id })
    }
  }
  return out
}

/** Normalizes raw material entries into `IWorkbenchMaterialItem` records in O(n). */
function normalizeMaterials(raw: unknown): {
  readonly items: readonly IWorkbenchMaterialItem[]
  readonly loading: boolean
  readonly error?: string
} {
  /** Unwrapped resource or array collection. */
  const resolved = resolveCollection(raw, ['materials', 'items'])
  /** Normalized material list. */
  const out: IWorkbenchMaterialItem[] = []
  for (let i = 0; i < resolved.items.length; i += 1) {
    /** Current raw item. */
    const item = resolved.items[i]
    if (typeof item === 'string') {
      out.push({ id: item, label: item })
    } else if (item !== null && typeof item === 'object') {
      /** Material record. */
      const rec = item as Record<string, unknown>
      /** Resolved material identifier. */
      const id = asText(rec.id ?? rec.partId ?? rec.name) || `mat-${i}`
      out.push({
        id,
        label: asText(rec.label ?? rec.title ?? rec.name) || id,
        library: asText(rec.library) || undefined,
        description: asText(rec.description) || undefined
      })
    }
  }
  return { items: out, loading: resolved.loading, error: resolved.error }
}

/** Normalizes raw audit entries into `IWorkbenchAuditEntry` records in O(n). */
function normalizeAuditEntries(raw: unknown): {
  readonly items: readonly IWorkbenchAuditEntry[]
  readonly loading: boolean
  readonly error?: string
} {
  /** Unwrapped resource or array collection. */
  const resolved = resolveCollection(raw, ['entries', 'items', 'audit'])
  /** Normalized audit entry list. */
  const out: IWorkbenchAuditEntry[] = []
  for (let i = 0; i < resolved.items.length; i += 1) {
    /** Current raw audit item. */
    const item = resolved.items[i]
    if (item !== null && typeof item === 'object') {
      /** Audit object record. */
      const rec = item as Record<string, unknown>
      /** Resolved entry identifier. */
      const id = asText(rec.id ?? rec.eventId) || `entry-${i}`
      out.push({
        id,
        timestamp: asText(rec.timestamp ?? rec.at ?? rec.createdAt),
        actor: asText(rec.actor ?? rec.principal ?? rec.user),
        action: asText(rec.action ?? rec.command ?? rec.event),
        target: asText(rec.target ?? rec.resource ?? rec.subject),
        status: asText(rec.status ?? rec.outcome) || 'ok',
        raw: rec
      })
    }
  }
  return { items: out, loading: resolved.loading, error: resolved.error }
}

/** Normalizes raw release channels into `IWorkbenchReleaseChannel` records in O(n). */
function normalizeChannels(raw: unknown): {
  readonly items: readonly IWorkbenchReleaseChannel[]
  readonly loading: boolean
  readonly error?: string
} {
  /** Unwrapped resource or array collection. */
  const resolved = resolveCollection(raw, ['channels', 'items'])
  /** Normalized channel list. */
  const out: IWorkbenchReleaseChannel[] = []
  for (let i = 0; i < resolved.items.length; i += 1) {
    /** Current raw channel entry. */
    const item = resolved.items[i]
    if (typeof item === 'string') {
      out.push({ id: item, name: item })
    } else if (item !== null && typeof item === 'object') {
      /** Channel object record. */
      const rec = item as Record<string, unknown>
      /** Resolved channel identifier. */
      const id = asText(rec.id ?? rec.name) || `channel-${i}`
      out.push({
        id,
        name: asText(rec.name ?? rec.label) || id,
        snapshot: asText(rec.snapshot ?? rec.snapshotId ?? rec.version),
        status: asText(rec.status) || 'ready'
      })
    }
  }
  return { items: out, loading: resolved.loading, error: resolved.error }
}

/** Normalizes raw role options into unique string names in O(n). */
function normalizeRoles(raw: unknown): readonly string[] {
  /** Unwrapped roles list. */
  const { items } = resolveCollection(raw, ['roles', 'items'])
  if (items.length === 0) return DEFAULT_ROLES
  /** Deduplicated role name list. */
  const out: string[] = []
  /** Seen role set for O(1) deduplication. */
  const seen = new Set<string>()
  for (const item of items) {
    /** Extracted role id. */
    const role =
      typeof item === 'string'
        ? item
        : item !== null && typeof item === 'object'
          ? asText((item as Record<string, unknown>).id ?? (item as Record<string, unknown>).name)
          : ''
    if (role !== '' && !seen.has(role)) {
      seen.add(role)
      out.push(role)
    }
  }
  return out.length > 0 ? out : DEFAULT_ROLES
}

/** Normalizes raw member entries into `IWorkbenchMemberItem` records in O(n). */
function normalizeMembers(raw: unknown): {
  readonly items: readonly IWorkbenchMemberItem[]
  readonly loading: boolean
  readonly error?: string
} {
  /** Unwrapped resource or array collection. */
  const resolved = resolveCollection(raw, ['members', 'items'])
  /** Normalized member list. */
  const out: IWorkbenchMemberItem[] = []
  for (let i = 0; i < resolved.items.length; i += 1) {
    /** Current raw member item. */
    const item = resolved.items[i]
    if (item !== null && typeof item === 'object') {
      /** Member object record. */
      const rec = item as Record<string, unknown>
      /** Resolved member id. */
      const id = asText(rec.id ?? rec.userId ?? rec.email) || `member-${i}`
      out.push({
        id,
        email: asText(rec.email ?? rec.principal) || id,
        name: asText(rec.name ?? rec.displayName) || undefined,
        role: asText(rec.role) || 'viewer'
      })
    }
  }
  return { items: out, loading: resolved.loading, error: resolved.error }
}

/** Props for an individual command button in `WorkbenchCommandBar`. */
type ICommandActionButtonProps = {
  /** Command descriptor to render. */
  readonly command: IWorkbenchCommandItem
  /** Current tenant scope. */
  readonly tenant: string
  /** Current workspace scope. */
  readonly workspace: string
  /** Current project scope. */
  readonly project: string
  /** Optional click callback. */
  readonly onRunCommand?: (detail: IWorkbenchRunCommandEvent) => void | Promise<void>
}

/** Individual command button extracted to keep callback nesting to one level. */
function CommandActionButton(props: ICommandActionButtonProps): ReactNode {
  /** Display label for the command button. */
  const label = props.command.label ?? props.command.id
  return (
    <button
      type="button"
      data-command-id={props.command.id}
      disabled={props.command.disabled}
      onClick={() => {
        void props.onRunCommand?.({
          id: props.command.id,
          label,
          tenant: props.tenant,
          workspace: props.workspace,
          project: props.project
        })
      }}
    >
      {label}
    </button>
  )
}

/** Scope & command toolbar (`workbench:command-bar`). */
export function WorkbenchCommandBar(props: IWorkbenchCommandBarProps): ReactNode {
  /** Controlled tenant prop string. */
  const propTenant = asText(props.tenant)
  /** Controlled workspace prop string. */
  const propWorkspace = asText(props.workspace)
  /** Controlled project prop string. */
  const propProject = asText(props.project)
  /** Draft tenant scope value. */
  const [tenant, setTenant] = useState(propTenant)
  /** Draft workspace scope value. */
  const [workspace, setWorkspace] = useState(propWorkspace)
  /** Draft project scope value. */
  const [project, setProject] = useState(propProject)

  useEffect(() => {
    setTenant(propTenant)
  }, [propTenant])

  useEffect(() => {
    setWorkspace(propWorkspace)
  }, [propWorkspace])

  useEffect(() => {
    setProject(propProject)
  }, [propProject])

  /** Normalized command actions list. */
  const commands = normalizeCommands(props.commands)

  return (
    <header
      role="banner"
      aria-label="Workbench Command Bar"
      data-slot="workbench-command-bar"
      className={props.className}
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
        ...props.style
      }}
      {...pickDomAttrs(props.attrs)}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <label>
          <span>Tenant</span>
          <input
            type="text"
            aria-label="Tenant"
            data-scope-field="tenant"
            value={tenant}
            onChange={(event) => setTenant(event.target.value)}
          />
        </label>
        <label>
          <span>Workspace</span>
          <input
            type="text"
            aria-label="Workspace"
            data-scope-field="workspace"
            value={workspace}
            onChange={(event) => setWorkspace(event.target.value)}
          />
        </label>
        <label>
          <span>Project</span>
          <input
            type="text"
            aria-label="Project"
            data-scope-field="project"
            value={project}
            onChange={(event) => setProject(event.target.value)}
          />
        </label>
        <button
          type="button"
          data-action="switch-scope"
          onClick={() => {
            void props.onSwitchScope?.({ tenant, workspace, project })
          }}
        >
          Switch Scope
        </button>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        {commands.map((command) => (
          <CommandActionButton
            key={command.id}
            command={command}
            tenant={tenant}
            workspace={workspace}
            project={project}
            onRunCommand={props.onRunCommand}
          />
        ))}
        {props.children}
      </div>
    </header>
  )
}

/** Props for one library button inside `WorkbenchLibraryBrowser`. */
type ILibraryOptionProps = {
  /** Library record to render. */
  readonly library: IWorkbenchLibraryItem
  /** Whether this library is selected. */
  readonly selected: boolean
  /** Callback fired on click. */
  readonly onSelectLibrary?: (detail: IWorkbenchSelectLibraryEvent) => void | Promise<void>
}

/** Library selector item extracted to module scope for one-level callbacks. */
function LibraryOptionButton(props: ILibraryOptionProps): ReactNode {
  return (
    <button
      type="button"
      role="option"
      aria-selected={props.selected}
      data-library-id={props.library.id}
      onClick={() => {
        void props.onSelectLibrary?.({ libraryId: props.library.id, library: props.library })
      }}
    >
      {props.library.label ?? props.library.id}
    </button>
  )
}

/** Props for one material row button inside `WorkbenchLibraryBrowser`. */
type IMaterialRowProps = {
  /** Material record to render. */
  readonly material: IWorkbenchMaterialItem
  /** Callback fired on click. */
  readonly onSelectMaterial?: (detail: IWorkbenchSelectMaterialEvent) => void | Promise<void>
}

/** Material item button extracted to module scope for one-level callbacks. */
function MaterialRowButton(props: IMaterialRowProps): ReactNode {
  return (
    <li>
      <button
        type="button"
        data-material-id={props.material.id}
        onClick={() => {
          void props.onSelectMaterial?.({ materialId: props.material.id, material: props.material })
        }}
      >
        <span>{props.material.label ?? props.material.id}</span>
        {props.material.library ? <small> ({props.material.library})</small> : null}
      </button>
    </li>
  )
}

/** Material library catalog browser (`workbench:library-browser`). */
export function WorkbenchLibraryBrowser(props: IWorkbenchLibraryBrowserProps): ReactNode {
  /** Initial/controlled search query prop. */
  const propQuery = asText(props.query)
  /** Active library id prop. */
  const selectedLibrary = asText(props.selectedLibrary)
  /** Local reactive search query state. */
  const [filterText, setFilterText] = useState(propQuery)

  useEffect(() => {
    setFilterText(propQuery)
  }, [propQuery])

  /** Normalized libraries list. */
  const libraries = normalizeLibraries(props.libraries)
  /** Normalized materials collection and resource state. */
  const materials = normalizeMaterials(props.materials)
  /** Lowercased search needle for O(n) filtering. */
  const needle = filterText.trim().toLowerCase()
  /** Materials filtered by selected library and search query in one pass. */
  const visibleMaterials = materials.items.filter((mat) => {
    if (selectedLibrary !== '' && mat.library !== undefined && mat.library !== selectedLibrary) {
      return false
    }
    if (needle === '') return true
    return (
      mat.id.toLowerCase().includes(needle) ||
      (mat.label ?? '').toLowerCase().includes(needle) ||
      (mat.description ?? '').toLowerCase().includes(needle)
    )
  })

  return (
    <section
      aria-label="Library Browser"
      data-slot="workbench-library-browser"
      data-selected-library={selectedLibrary}
      className={props.className}
      style={{ display: 'flex', flexDirection: 'column', gap: '12px', ...props.style }}
      {...pickDomAttrs(props.attrs)}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <input
          type="search"
          aria-label="Filter materials"
          placeholder="Search materials..."
          data-field="material-query"
          value={filterText}
          onChange={(event) => setFilterText(event.target.value)}
        />
        <button
          type="button"
          data-action="create-material"
          onClick={() => {
            void props.onCreateMaterial?.({ libraryId: selectedLibrary, query: filterText })
          }}
        >
          Create Material
        </button>
      </div>
      {libraries.length > 0 ? (
        <div role="listbox" aria-label="Libraries" style={{ display: 'flex', gap: '6px' }}>
          {libraries.map((library) => (
            <LibraryOptionButton
              key={library.id}
              library={library}
              selected={library.id === selectedLibrary}
              onSelectLibrary={props.onSelectLibrary}
            />
          ))}
        </div>
      ) : null}
      {materials.error ? <p role="alert">{materials.error}</p> : null}
      {materials.loading ? <p aria-busy="true">Loading materials...</p> : null}
      <ul data-slot="workbench-material-list">
        {visibleMaterials.map((material) => (
          <MaterialRowButton
            key={material.id}
            material={material}
            onSelectMaterial={props.onSelectMaterial}
          />
        ))}
      </ul>
      {props.children}
    </section>
  )
}

/** Props for one audit log table row in `WorkbenchAuditTable`. */
type IAuditTableRowProps = {
  /** Normalized audit entry record. */
  readonly entry: IWorkbenchAuditEntry
  /** Callback fired when inspecting this row. */
  readonly onInspectEntry?: (detail: IWorkbenchInspectEntryEvent) => void | Promise<void>
}

/** Audit log table row extracted to module scope for one-level callbacks. */
function AuditTableRow(props: IAuditTableRowProps): ReactNode {
  return (
    <tr data-audit-entry-id={props.entry.id}>
      <td>{props.entry.timestamp}</td>
      <td>{props.entry.actor}</td>
      <td>{props.entry.action}</td>
      <td>{props.entry.target}</td>
      <td>{props.entry.status}</td>
      <td>
        <button
          type="button"
          data-inspect-entry={props.entry.id}
          onClick={() => {
            void props.onInspectEntry?.({ entryId: props.entry.id, entry: props.entry })
          }}
        >
          Inspect
        </button>
      </td>
    </tr>
  )
}

/** Paginated governance audit table (`workbench:audit-table`). */
export function WorkbenchAuditTable(props: IWorkbenchAuditTableProps): ReactNode {
  /** Normalized audit entries and resource status. */
  const resolved = normalizeAuditEntries(props.entries)
  /** Pagination cursor text. */
  const cursor = asText(props.cursor)
  /** Combined loading indicator from prop and bound resource snapshot. */
  const isLoading = Boolean(props.loading) || resolved.loading

  return (
    <section
      aria-label="Audit Log"
      aria-busy={isLoading}
      data-slot="workbench-audit-table"
      data-cursor={cursor}
      className={props.className}
      style={{ display: 'flex', flexDirection: 'column', gap: '8px', ...props.style }}
      {...pickDomAttrs(props.attrs)}
    >
      {resolved.error ? <p role="alert">{resolved.error}</p> : null}
      <table>
        <thead>
          <tr>
            <th>Time</th>
            <th>Actor</th>
            <th>Action</th>
            <th>Target</th>
            <th>Status</th>
            <th>Details</th>
          </tr>
        </thead>
        <tbody>
          {resolved.items.length === 0 ? (
            <tr>
              <td colSpan={6}>{isLoading ? 'Loading audit entries...' : 'No audit entries'}</td>
            </tr>
          ) : (
            resolved.items.map((entry) => (
              <AuditTableRow key={entry.id} entry={entry} onInspectEntry={props.onInspectEntry} />
            ))
          )}
        </tbody>
      </table>
      {cursor !== '' || props.onLoadMore !== undefined ? (
        <div>
          <button
            type="button"
            data-action="load-more"
            disabled={isLoading}
            onClick={() => {
              void props.onLoadMore?.({ cursor })
            }}
          >
            Load More
          </button>
        </div>
      ) : null}
      {props.children}
    </section>
  )
}

/** Props for one release channel card in `WorkbenchReleasePipeline`. */
type IReleaseChannelCardProps = {
  /** Release channel record. */
  readonly channel: IWorkbenchReleaseChannel
  /** Active pipeline snapshot id. */
  readonly activeSnapshot: string
  /** Callback fired on promote click. */
  readonly onPromote?: (detail: IWorkbenchReleaseActionEvent) => void | Promise<void>
  /** Callback fired on rollback click. */
  readonly onRollback?: (detail: IWorkbenchReleaseActionEvent) => void | Promise<void>
}

/** Individual release channel item extracted to module scope for one-level callbacks. */
function ReleaseChannelCard(props: IReleaseChannelCardProps): ReactNode {
  return (
    <article
      data-channel-id={props.channel.id}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px'
      }}
    >
      <div>
        <strong>{props.channel.name ?? props.channel.id}</strong>
        <span> · {props.channel.snapshot || 'none'}</span>
        <span> ({props.channel.status})</span>
      </div>
      <div style={{ display: 'flex', gap: '6px' }}>
        <button
          type="button"
          data-promote-channel={props.channel.id}
          onClick={() => {
            void props.onPromote?.({
              channelId: props.channel.id,
              channel: props.channel,
              activeSnapshot: props.activeSnapshot
            })
          }}
        >
          Promote
        </button>
        <button
          type="button"
          data-rollback-channel={props.channel.id}
          onClick={() => {
            void props.onRollback?.({
              channelId: props.channel.id,
              channel: props.channel,
              activeSnapshot: props.activeSnapshot
            })
          }}
        >
          Rollback
        </button>
      </div>
    </article>
  )
}

/** Multi-channel release promotion and rollback panel (`workbench:release-pipeline`). */
export function WorkbenchReleasePipeline(props: IWorkbenchReleasePipelineProps): ReactNode {
  /** Normalized release channels and resource status. */
  const resolved = normalizeChannels(props.channels)
  /** Active snapshot id string. */
  const activeSnapshot = asText(props.activeSnapshot)

  return (
    <section
      aria-label="Release Pipeline"
      data-slot="workbench-release-pipeline"
      data-active-snapshot={activeSnapshot}
      className={props.className}
      style={{ display: 'flex', flexDirection: 'column', gap: '10px', ...props.style }}
      {...pickDomAttrs(props.attrs)}
    >
      <header>
        <span>Active Snapshot: </span>
        <code data-role="active-snapshot">{activeSnapshot || 'unselected'}</code>
      </header>
      {resolved.error ? <p role="alert">{resolved.error}</p> : null}
      {resolved.loading ? <p aria-busy="true">Loading channels...</p> : null}
      {resolved.items.map((channel) => (
        <ReleaseChannelCard
          key={channel.id}
          channel={channel}
          activeSnapshot={activeSnapshot}
          onPromote={props.onPromote}
          onRollback={props.onRollback}
        />
      ))}
      {props.children}
    </section>
  )
}

/** Props for one member row inside `WorkbenchMemberList`. */
type IMemberListRowProps = {
  /** Normalized member item. */
  readonly member: IWorkbenchMemberItem
  /** Available role choices. */
  readonly roles: readonly string[]
  /** Callback fired when the role selector changes. */
  readonly onChangeRole?: (detail: IWorkbenchChangeRoleEvent) => void | Promise<void>
  /** Callback fired when the remove button is clicked. */
  readonly onRemove?: (detail: IWorkbenchRemoveMemberEvent) => void | Promise<void>
}

/** Single member row extracted to module scope for one-level callbacks. */
function MemberListRow(props: IMemberListRowProps): ReactNode {
  return (
    <tr data-member-id={props.member.id}>
      <td>{props.member.name ?? props.member.email}</td>
      <td>{props.member.email}</td>
      <td>
        <select
          aria-label={`Role for ${props.member.email}`}
          data-role-member={props.member.id}
          value={props.member.role}
          onChange={(event) => {
            void props.onChangeRole?.({
              memberId: props.member.id,
              member: props.member,
              role: event.target.value
            })
          }}
        >
          {props.roles.map((role) => (
            <option key={role} value={role}>
              {role}
            </option>
          ))}
        </select>
      </td>
      <td>
        <button
          type="button"
          data-remove-member={props.member.id}
          onClick={() => {
            void props.onRemove?.({ memberId: props.member.id, member: props.member })
          }}
        >
          Remove
        </button>
      </td>
    </tr>
  )
}

/** Workspace/tenant membership table with invite, role change, and remove (`workbench:member-list`). */
export function WorkbenchMemberList(props: IWorkbenchMemberListProps): ReactNode {
  /** Normalized members collection and resource status. */
  const resolved = normalizeMembers(props.members)
  /** Normalized role options list. */
  const roles = normalizeRoles(props.roles)
  /** Invitee email input state. */
  const [inviteEmail, setInviteEmail] = useState('')
  /** Selected invite role state. */
  const [inviteRole, setInviteRole] = useState(roles[0] ?? 'viewer')

  return (
    <section
      aria-label="Member List"
      data-slot="workbench-member-list"
      className={props.className}
      style={{ display: 'flex', flexDirection: 'column', gap: '12px', ...props.style }}
      {...pickDomAttrs(props.attrs)}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <input
          type="email"
          aria-label="Invite email"
          placeholder="member@company.com"
          data-field="invite-email"
          value={inviteEmail}
          onChange={(event) => setInviteEmail(event.target.value)}
        />
        <select
          aria-label="Invite role"
          data-field="invite-role"
          value={inviteRole}
          onChange={(event) => setInviteRole(event.target.value)}
        >
          {roles.map((role) => (
            <option key={role} value={role}>
              {role}
            </option>
          ))}
        </select>
        <button
          type="button"
          data-action="invite-member"
          onClick={() => {
            void props.onInvite?.({ email: inviteEmail, role: inviteRole })
          }}
        >
          Invite
        </button>
      </div>
      {resolved.error ? <p role="alert">{resolved.error}</p> : null}
      {resolved.loading ? <p aria-busy="true">Loading members...</p> : null}
      <table>
        <thead>
          <tr>
            <th>Member</th>
            <th>Email</th>
            <th>Role</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {resolved.items.map((member) => (
            <MemberListRow
              key={member.id}
              member={member}
              roles={roles}
              onChangeRole={props.onChangeRole}
              onRemove={props.onRemove}
            />
          ))}
        </tbody>
      </table>
      {props.children}
    </section>
  )
}
