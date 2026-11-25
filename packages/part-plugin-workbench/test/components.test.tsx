/**
 * Browser rendering and runtime tests for `@migaia/part-plugin-workbench`: `WorkbenchCommandBar`,
 * `WorkbenchLibraryBrowser`, `WorkbenchAuditTable`, `WorkbenchReleasePipeline`,
 * `WorkbenchMemberList`, `initialWorkbenchSession`, and `runWorkbenchCommand`.
 */
import type { ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  initialWorkbenchSession,
  PartWorkbenchErrorCode,
  runWorkbenchCommand,
  WorkbenchAuditTable,
  WorkbenchCommandBar,
  WorkbenchLibraryBrowser,
  WorkbenchMemberList,
  WorkbenchReleasePipeline
} from '../src/runtime-entry.ts'

/** Active React root disposed after each test. */
let activeRoot: Root | undefined
/** Active DOM container removed after each test. */
let activeHost: HTMLDivElement | undefined

/** Waits for React 19 concurrent renders to commit to the DOM. */
async function flushDom(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 25))
}

/** Mounts a React node into an isolated DOM container. */
async function mountNode(node: ReactNode): Promise<HTMLDivElement> {
  activeHost = document.createElement('div')
  document.body.appendChild(activeHost)
  activeRoot = createRoot(activeHost)
  activeRoot.render(node)
  await flushDom()
  return activeHost
}

/** Sets an input value in React 19 controlled inputs via the native setter and dispatches input. */
function setInputValue(input: HTMLInputElement | HTMLSelectElement, value: string): void {
  /** Prototype for native value setter lookup. */
  const proto =
    input instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
  /** Native value descriptor. */
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value')
  descriptor?.set?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

afterEach(() => {
  activeRoot?.unmount()
  activeRoot = undefined
  activeHost?.remove()
  activeHost = undefined
})

describe('@migaia/part-plugin-workbench React runtime components', () => {
  it('renders WorkbenchCommandBar and triggers onRunCommand and onSwitchScope', async () => {
    /** Mock callback for command execution. */
    const onRunCommand = vi.fn()
    /** Mock callback for scope switches. */
    const onSwitchScope = vi.fn()
    /** Mounted host element. */
    const host = await mountNode(
      <WorkbenchCommandBar
        tenant="acme"
        workspace="core"
        project="console"
        commands={[{ id: 'publish', label: 'Publish Snapshot' }]}
        onRunCommand={onRunCommand}
        onSwitchScope={onSwitchScope}
      />
    )
    /** Command trigger button. */
    const cmdBtn = host.querySelector('[data-command-id="publish"]') as HTMLButtonElement
    expect(cmdBtn).not.toBeNull()
    cmdBtn.click()
    await flushDom()
    expect(onRunCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'publish',
        tenant: 'acme',
        workspace: 'core',
        project: 'console'
      })
    )

    /** Workspace input element. */
    const wsInput = host.querySelector('[data-scope-field="workspace"]') as HTMLInputElement
    setInputValue(wsInput, 'platform')
    await flushDom()
    /** Switch scope button. */
    const switchBtn = host.querySelector('[data-action="switch-scope"]') as HTMLButtonElement
    switchBtn.click()
    await flushDom()
    expect(onSwitchScope).toHaveBeenCalledWith(
      expect.objectContaining({ tenant: 'acme', workspace: 'platform', project: 'console' })
    )
  })

  it('renders WorkbenchLibraryBrowser and triggers onSelectLibrary, onSelectMaterial, and onCreateMaterial', async () => {
    /** Mock callback for library selection. */
    const onSelectLibrary = vi.fn()
    /** Mock callback for material selection. */
    const onSelectMaterial = vi.fn()
    /** Mock callback for creating a material. */
    const onCreateMaterial = vi.fn()
    /** Mounted host element. */
    const host = await mountNode(
      <WorkbenchLibraryBrowser
        libraries={[
          { id: 'shadcn', label: 'shadcn/ui' },
          { id: 'layout', label: 'Layouts' }
        ]}
        selectedLibrary="shadcn"
        query=""
        materials={{
          status: 'ready',
          data: [
            { id: 'shadcn:button', label: 'Button', library: 'shadcn' },
            { id: 'shadcn:card', label: 'Card', library: 'shadcn' }
          ]
        }}
        onSelectLibrary={onSelectLibrary}
        onSelectMaterial={onSelectMaterial}
        onCreateMaterial={onCreateMaterial}
      />
    )

    /** Layout library button. */
    const libBtn = host.querySelector('[data-library-id="layout"]') as HTMLButtonElement
    libBtn.click()
    await flushDom()
    expect(onSelectLibrary).toHaveBeenCalledWith(expect.objectContaining({ libraryId: 'layout' }))

    /** Material selection button. */
    const matBtn = host.querySelector('[data-material-id="shadcn:button"]') as HTMLButtonElement
    matBtn.click()
    await flushDom()
    expect(onSelectMaterial).toHaveBeenCalledWith(
      expect.objectContaining({ materialId: 'shadcn:button' })
    )

    /** Create material button. */
    const createBtn = host.querySelector('[data-action="create-material"]') as HTMLButtonElement
    createBtn.click()
    await flushDom()
    expect(onCreateMaterial).toHaveBeenCalledWith(expect.objectContaining({ libraryId: 'shadcn' }))
  })

  it('renders WorkbenchAuditTable and triggers onInspectEntry and onLoadMore', async () => {
    /** Mock callback for inspecting an entry. */
    const onInspectEntry = vi.fn()
    /** Mock callback for loading more entries. */
    const onLoadMore = vi.fn()
    /** Mounted host element. */
    const host = await mountNode(
      <WorkbenchAuditTable
        entries={[
          {
            id: 'aud-1',
            timestamp: '2026-11-25T00:00:00Z',
            actor: 'alice',
            action: 'release.promote',
            target: 'prod',
            status: 'ok'
          }
        ]}
        cursor="next-page-2"
        loading={false}
        onInspectEntry={onInspectEntry}
        onLoadMore={onLoadMore}
      />
    )

    /** Inspect button for the first audit row. */
    const inspectBtn = host.querySelector('[data-inspect-entry="aud-1"]') as HTMLButtonElement
    inspectBtn.click()
    await flushDom()
    expect(onInspectEntry).toHaveBeenCalledWith(expect.objectContaining({ entryId: 'aud-1' }))

    /** Load more pagination button. */
    const loadMoreBtn = host.querySelector('[data-action="load-more"]') as HTMLButtonElement
    loadMoreBtn.click()
    await flushDom()
    expect(onLoadMore).toHaveBeenCalledWith(expect.objectContaining({ cursor: 'next-page-2' }))
  })

  it('renders WorkbenchReleasePipeline and triggers onPromote and onRollback', async () => {
    /** Mock callback for channel promotion. */
    const onPromote = vi.fn()
    /** Mock callback for channel rollback. */
    const onRollback = vi.fn()
    /** Mounted host element. */
    const host = await mountNode(
      <WorkbenchReleasePipeline
        channels={[
          { id: 'staging', name: 'Staging', snapshot: 'snap-10', status: 'healthy' },
          { id: 'prod', name: 'Production', snapshot: 'snap-9', status: 'healthy' }
        ]}
        activeSnapshot="snap-11"
        onPromote={onPromote}
        onRollback={onRollback}
      />
    )

    /** Promote button for staging channel. */
    const promoteBtn = host.querySelector('[data-promote-channel="staging"]') as HTMLButtonElement
    promoteBtn.click()
    await flushDom()
    expect(onPromote).toHaveBeenCalledWith(
      expect.objectContaining({ channelId: 'staging', activeSnapshot: 'snap-11' })
    )

    /** Rollback button for prod channel. */
    const rollbackBtn = host.querySelector('[data-rollback-channel="prod"]') as HTMLButtonElement
    rollbackBtn.click()
    await flushDom()
    expect(onRollback).toHaveBeenCalledWith(
      expect.objectContaining({ channelId: 'prod', activeSnapshot: 'snap-11' })
    )
  })

  it('renders WorkbenchMemberList and triggers onInvite, onChangeRole, and onRemove', async () => {
    /** Mock callback for inviting a member. */
    const onInvite = vi.fn()
    /** Mock callback for changing a member role. */
    const onChangeRole = vi.fn()
    /** Mock callback for removing a member. */
    const onRemove = vi.fn()
    /** Mounted host element. */
    const host = await mountNode(
      <WorkbenchMemberList
        members={[{ id: 'mem-1', email: 'bob@acme.dev', name: 'Bob', role: 'editor' }]}
        roles={['owner', 'admin', 'editor', 'viewer']}
        onInvite={onInvite}
        onChangeRole={onChangeRole}
        onRemove={onRemove}
      />
    )

    /** Invite email input. */
    const emailInput = host.querySelector('[data-field="invite-email"]') as HTMLInputElement
    setInputValue(emailInput, 'carol@acme.dev')
    await flushDom()
    /** Invite submit button. */
    const inviteBtn = host.querySelector('[data-action="invite-member"]') as HTMLButtonElement
    inviteBtn.click()
    await flushDom()
    expect(onInvite).toHaveBeenCalledWith(expect.objectContaining({ email: 'carol@acme.dev' }))

    /** Role selector for mem-1. */
    const roleSelect = host.querySelector('[data-role-member="mem-1"]') as HTMLSelectElement
    setInputValue(roleSelect, 'admin')
    await flushDom()
    expect(onChangeRole).toHaveBeenCalledWith(
      expect.objectContaining({ memberId: 'mem-1', role: 'admin' })
    )

    /** Remove button for mem-1. */
    const removeBtn = host.querySelector('[data-remove-member="mem-1"]') as HTMLButtonElement
    removeBtn.click()
    await flushDom()
    expect(onRemove).toHaveBeenCalledWith(expect.objectContaining({ memberId: 'mem-1' }))
  })
})

describe('@migaia/part-plugin-workbench session and command transport', () => {
  it('exports initialWorkbenchSession with tenant, workspace, project, and principal fields', () => {
    expect(initialWorkbenchSession).toEqual({
      tenant: '',
      workspace: '',
      project: '',
      principal: ''
    })
  })

  it('executes runWorkbenchCommand via fetch and classifies rejections with error identity', async () => {
    /** Mock fetch returning a JSON success payload. */
    const okFetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ ok: true, data: { id: 'snap-42' } }), {
          status: 200,
          headers: { 'content-type': 'application/json' }
        })
    )
    /** Parsed command response. */
    const result = await runWorkbenchCommand<{ readonly id: string }>({
      command: 'snapshot.create',
      payload: { tag: 'v1' },
      endpoint: '/api/cmd',
      fetchImpl: okFetch
    })
    expect(okFetch).toHaveBeenCalledTimes(1)
    expect(result.ok).toBe(true)
    expect(result.data).toEqual({ id: 'snap-42' })

    /** Mock fetch returning a 422 coded refusal. */
    const rejectFetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ code: 'INVALID_TAG', message: 'Tag rejected' }), {
          status: 422,
          headers: { 'content-type': 'application/json' }
        })
    )
    await expect(
      runWorkbenchCommand({ command: 'snapshot.create', fetchImpl: rejectFetch })
    ).rejects.toMatchObject({
      source: 'part.workbench',
      code: PartWorkbenchErrorCode.commandRejected
    })
  })
})
