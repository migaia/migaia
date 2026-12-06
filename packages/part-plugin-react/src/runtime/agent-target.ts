/**
 * `useAgentTarget`: registers one generated page node with the end-user agent registry while it is
 * mounted. The registration reads the latest render's handlers and description, so an agent action
 * always runs the same handler a user press would run at that moment.
 */
import { useEffect, useRef, type RefObject } from 'react'
import {
  agentRegistry,
  type AgentRegistry,
  type IAgentEvent,
  type IAgentTarget
} from '@migaia/part-runtime'

/** What a generated page passes for one declared node on each render. */
export type IAgentTargetSpec = {
  /** Canonical node address (`node:<page>/<node>`). */
  readonly address: string
  /** Row of a node rendered inside a list template. */
  readonly itemIndex?: number
  readonly part: string
  /** Sentence shown to agents; already translated when the page declares `$t`. */
  readonly describe?: string
  readonly events: Readonly<Record<string, IAgentEvent>>
}

/** Registered view of one mounted node that always answers with the latest render's values. */
class LatestAgentTarget implements IAgentTarget {
  /** Element ref of the node's wrapper; read when an agent asks for the element. */
  readonly #ref: RefObject<Element | null>
  /** Ref holding the spec of the latest render. */
  readonly #spec: RefObject<IAgentTargetSpec>

  /** Binds the node's element ref and its latest-spec ref. */
  constructor(ref: RefObject<Element | null>, spec: RefObject<IAgentTargetSpec>) {
    this.#ref = ref
    this.#spec = spec
  }

  /** Node address; fixed for the registration because the hook re-registers when it changes. */
  get address(): string {
    return this.#spec.current.address
  }

  /** Row of the node; fixed for the registration like `address`. */
  get itemIndex(): number | undefined {
    return this.#spec.current.itemIndex
  }

  /** Part id of the node. */
  get part(): string {
    return this.#spec.current.part
  }

  /** Description of the latest render. */
  get describe(): string | undefined {
    return this.#spec.current.describe
  }

  /** Declared events with the latest render's handlers. */
  get events(): Readonly<Record<string, IAgentEvent>> {
    return this.#spec.current.events
  }

  /** Outer element of the node, or null when it is not rendered. */
  element(): Element | null {
    return this.#ref.current
  }
}

/**
 * Registers the node behind `ref` with `registry` (the shared one by default) on mount and removes
 * it on unmount or when its address or row changes. Handlers come from the latest render.
 */
export function useAgentTarget(
  ref: RefObject<Element | null>,
  spec: IAgentTargetSpec,
  registry: AgentRegistry = agentRegistry
): void {
  /** Spec of the latest render, read by the registered target. */
  const latest = useRef(spec)
  latest.current = spec
  useEffect(
    () => registry.register(new LatestAgentTarget(ref, latest)),
    [ref, registry, spec.address, spec.itemIndex]
  )
}
