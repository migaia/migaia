/**
 * Live presence between the people editing a hosted project and its agent: the focus a person
 * pointed the agent at, a short feed of the agent's MCP tool calls, the page and selection a person
 * views, and the problems the project's preview reported. Held in memory per project (a restart
 * clears it; nothing here is project content), and handed to the hosted MCP as its agent channel.
 */
import {
  MAX_PROBLEMS,
  SequencedFeed,
  type IAgentMapViewing,
  type IFeedPage,
  type IPreviewProblemReport
} from '@migaia/part-host'
import type {
  IAgentChannel,
  IDevServerFocusResponse,
  IMcpActivityReport,
  IPreviewProblemsPage
} from '@migaia/partom-cli'
import { prefixOf, type IProjectRef } from './project-core.ts'
import { LIMITS } from './service-rules.ts'

/** Focus a person set: the primary address, every address it covers, an optional note. */
export type IAgentFocus = {
  readonly address: string
  readonly addresses: readonly string[]
  readonly note?: string
  readonly ts: number
}

/** One agent tool call in the feed, numbered by the project's feed cursor. */
export type IAgentActivityItem = IMcpActivityReport & { readonly seq: number }

/** Feed answer: the calls after the asked cursor and the cursor to ask from next. */
export type IAgentActivityPage = {
  readonly cursor: number
  readonly items: readonly IAgentActivityItem[]
}

/**
 * Calls kept per project. The feed is a live view for an open editor, which reads it every few
 * seconds; older calls are in the audit trail.
 */
const FEED_CAPACITY = LIMITS.agentFeed.shown

/** Presence of one project: focus, view and a ring buffer of recent agent calls. */
class ProjectPresence {
  /** Focus a person set; null until one is set. */
  #focus: IAgentFocus | null = null
  /** Page and selection a person last reported viewing; null until one reports. */
  viewing: IAgentMapViewing | null = null
  /** Ring buffer of the last `FEED_CAPACITY` calls, oldest overwritten first. */
  readonly #ring: (IAgentActivityItem | undefined)[] = Array.from({ length: FEED_CAPACITY })
  /** Sequence number of the newest call; 0 before any call. */
  #seq = 0

  /** Replaces the focus. */
  setFocus(focus: IAgentFocus | null): void {
    this.#focus = focus
  }

  /** Current focus, null when none was set. */
  get focus(): IAgentFocus | null {
    return this.#focus
  }

  /** Appends one call, overwriting the oldest when full. */
  push(report: IMcpActivityReport): void {
    this.#seq += 1
    this.#ring[this.#seq % FEED_CAPACITY] = { ...report, seq: this.#seq }
  }

  /** Calls numbered after `after`, oldest first (at most `FEED_CAPACITY`). */
  after(after: number): IAgentActivityPage {
    /** Oldest sequence number still held. */
    const first = Math.max(after + 1, this.#seq - FEED_CAPACITY + 1, 1)
    /** Calls in order. */
    const items: IAgentActivityItem[] = []
    // Bounded by FEED_CAPACITY (a rule of the `service-limits` unit).
    for (let seq = first; seq <= this.#seq; seq += 1) {
      /** Held call. */
      const item = this.#ring[seq % FEED_CAPACITY]
      if (item !== undefined && item.seq === seq) items.push(item)
    }
    return { cursor: this.#seq, items }
  }
}

/** Agent channel of one project, bound to the presence service and the project. */
class PresenceChannel implements IAgentChannel {
  /** Presence service the channel reads and writes. */
  readonly #service: AgentPresenceService
  /** Project the channel serves. */
  readonly #ref: IProjectRef

  /** Binds the channel to project `ref` of `service`. */
  constructor(service: AgentPresenceService, ref: IProjectRef) {
    this.#service = service
    this.#ref = ref
  }

  /** Records one agent call in the feed. */
  report = (activity: IMcpActivityReport): void => {
    this.#service.report(this.#ref, activity)
  }

  /** Focus a person set, the recent calls as the trail, and what a person views. */
  focus = async (): Promise<IDevServerFocusResponse> => ({
    ok: true,
    focus: this.#service.focus(this.#ref),
    trail: this.#service.activity(this.#ref, 0).items as unknown as readonly Record<
      string,
      unknown
    >[],
    viewing: this.#service.viewing(this.#ref)
  })

  /** Problems the project's preview reported after `after`. */
  problems = async (after: number): Promise<IPreviewProblemsPage> =>
    this.#service.problems(this.#ref, after)
}

/** Presence of every hosted project, created on first use. */
export class AgentPresenceService {
  /** Presence by project storage prefix. */
  readonly #projects = new Map<string, ProjectPresence>()
  /** Problems each project's preview reported, keyed by project storage prefix. */
  readonly #problems = new SequencedFeed<IPreviewProblemReport>(MAX_PROBLEMS)

  /** Presence of `ref`, created on first use. */
  #of(ref: IProjectRef): ProjectPresence {
    /** Key of the project. */
    const key = prefixOf(ref)
    /** Existing presence. */
    let presence = this.#projects.get(key)
    if (presence === undefined) {
      presence = new ProjectPresence()
      this.#projects.set(key, presence)
    }
    return presence
  }

  /** Agent channel the hosted MCP of `ref` uses. */
  channel(ref: IProjectRef): IAgentChannel {
    return new PresenceChannel(this, ref)
  }

  /** Records one agent call of `ref` in its feed. */
  report(ref: IProjectRef, activity: IMcpActivityReport): void {
    this.#of(ref).push(activity)
  }

  /** Records what a person of `ref` views; replaces the earlier view. */
  setViewing(ref: IProjectRef, viewing: IAgentMapViewing): void {
    this.#of(ref).viewing = viewing
  }

  /** Page and selection a person of `ref` last reported, null when none did. */
  viewing(ref: IProjectRef): IAgentMapViewing | null {
    return this.#of(ref).viewing
  }

  /** Records one problem the preview of `ref` reported. */
  recordProblem(ref: IProjectRef, problem: IPreviewProblemReport): void {
    this.#problems.push(prefixOf(ref), problem)
  }

  /** Problems the preview of `ref` reported after cursor `after`. */
  problems(
    ref: IProjectRef,
    after: number
  ): IFeedPage<IPreviewProblemReport & { readonly seq: number }> {
    return this.#problems.after(prefixOf(ref), after)
  }

  /** Sets the focus of `ref`; null clears it. */
  setFocus(ref: IProjectRef, focus: IAgentFocus | null): void {
    this.#of(ref).setFocus(focus)
  }

  /** Focus of `ref`, null when none was set. */
  focus(ref: IProjectRef): IAgentFocus | null {
    return this.#of(ref).focus
  }

  /** Agent calls of `ref` after cursor `after`. */
  activity(ref: IProjectRef, after: number): IAgentActivityPage {
    return this.#of(ref).after(after)
  }
}

/**
 * Focus written by a `POST …/agent/focus` body at time `ts`: `address` (required for a focus), the
 * string entries of `addresses` (the address alone when absent or empty), and a string `note`. A
 * body without an `address` string clears the focus.
 */
export function focusOf(body: Readonly<Record<string, unknown>>, ts: number): IAgentFocus | null {
  if (typeof body.address !== 'string' || body.address === '') return null
  /** String addresses given. */
  const addresses: string[] = []
  if (Array.isArray(body.addresses))
    for (const entry of body.addresses) if (typeof entry === 'string') addresses.push(entry)
  return {
    address: body.address,
    addresses: addresses.length > 0 ? addresses : [body.address],
    ...(typeof body.note === 'string' ? { note: body.note } : {}),
    ts
  }
}
