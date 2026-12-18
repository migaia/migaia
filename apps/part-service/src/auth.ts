import type { SessionApp } from '@migaia/part-contract/commands'
import type { IPrincipalOptions, IPrincipalSource } from './command-http.ts'
import { readAgentToken } from './identity/agents.ts'
import { appOfClient } from './identity/app-clients.ts'
import { truncateCodePoints } from './identity/crypto.ts'
import { readPersonalToken } from './identity/personal-tokens.ts'
import { readAgent, readUser } from './identity/principals.ts'
import type { SessionStore } from './identity/sessions.ts'
import { tenantRoleOf } from './identity/tenants.ts'
import type { IResolvedPrincipal } from './identity/types.ts'
import type { CatalogStore } from './store.ts'
import { IdentityHeader } from './text.ts'
import { SIGN_IN } from './service-rules.ts'

/** Code points of a forwarded user agent kept on a session. */
const DEVICE_MAX = SIGN_IN.device.nameLength

/** Forwarded client facts a request carries, before credentials are judged. */
type IClientFacts = {
  readonly address: string
  readonly device: string
  readonly origin: string | null
}

/**
 * The single identity entry: resolves `Session`, `Bearer` agent token, `Bearer pat_…` personal
 * token and `AppClient` credentials into an `IResolvedPrincipal`. Forwarded `TS-Client-*` headers
 * are adopted only with a valid app client credential (in `TS-Authorization`, or in `TS-App-Client`
 * matching the session's app); otherwise the connection address counts. Byte reads pass `slide:
 * false`, so loading assets never keeps a session alive.
 */
export class PrincipalResolver implements IPrincipalSource {
  /** Store. */
  readonly #store: CatalogStore
  /** Sessions. */
  readonly #sessions: SessionStore
  /** Service clock. */
  readonly #clock: () => number

  /** Binds the resolver. */
  constructor(store: CatalogStore, sessions: SessionStore, clock: () => number) {
    this.#store = store
    this.#sessions = sessions
    this.#clock = clock
  }

  /** Resolves the caller of one request. */
  async principalOf(
    request: Request,
    options: IPrincipalOptions = {}
  ): Promise<IResolvedPrincipal> {
    /** Credential header. */
    const authorization = request.headers.get(IdentityHeader.authorization) ?? ''
    /** Request origin. */
    const origin = request.headers.get('origin')
    if (authorization.startsWith(IdentityHeader.schemeAppClient)) {
      /** App of the credential. */
      const app = await appOfClient(
        this.#store.kv,
        authorization.slice(IdentityHeader.schemeAppClient.length)
      )
      /** Client facts. */
      const facts = this.#facts(request, options, app !== undefined, origin)
      return app === undefined
        ? { sort: 'none', id: '', actor: '', ...facts }
        : { sort: 'app', id: '', actor: app, credential: 'app-client', appClient: app, ...facts }
    }
    if (authorization.startsWith(IdentityHeader.schemeSession))
      return this.#session(
        request,
        authorization.slice(IdentityHeader.schemeSession.length),
        options,
        origin
      )
    if (authorization.startsWith(IdentityHeader.schemeBearer))
      return this.#bearer(
        authorization.slice(IdentityHeader.schemeBearer.length),
        this.#facts(request, options, false, origin)
      )
    return { sort: 'none', id: '', actor: '', ...this.#facts(request, options, false, origin) }
  }

  /** Client address, device and origin; forwarded headers only with a valid app client. */
  #facts(
    request: Request,
    options: IPrincipalOptions,
    trusted: boolean,
    origin: string | null
  ): IClientFacts {
    /** Connection address. */
    const connection = options.address ?? ''
    if (!trusted) return { address: connection, device: '', origin }
    return {
      address: request.headers.get(IdentityHeader.clientAddress) ?? connection,
      device: truncateCodePoints(request.headers.get(IdentityHeader.clientAgent) ?? '', DEVICE_MAX),
      origin
    }
  }

  /** `Session` credential, with the optional `TS-App-Client` of the same app. */
  async #session(
    request: Request,
    id: string,
    options: IPrincipalOptions,
    origin: string | null
  ): Promise<IResolvedPrincipal> {
    /** Resolved session. */
    const resolved = await this.#sessions.resolve(this.#store.kv, id, options.slide !== false)
    /** App of the forwarded app client header. */
    const clientHeader = request.headers.get(IdentityHeader.appClient)
    /** App of a valid app client header. */
    const clientApp: SessionApp | undefined =
      clientHeader === null ? undefined : await appOfClient(this.#store.kv, clientHeader)
    if (resolved === undefined)
      return {
        sort: 'none',
        id: '',
        actor: '',
        sessionInvalid: true,
        ...this.#facts(request, options, clientApp !== undefined, origin)
      }
    /** Matching app client. */
    const matched = clientApp === resolved.record.app ? clientApp : undefined
    /** User record. */
    const user = await readUser(this.#store.kv, resolved.record.user)
    if (user === undefined)
      return {
        sort: 'none',
        id: '',
        actor: '',
        sessionInvalid: true,
        ...this.#facts(request, options, false, origin)
      }
    /** Home tenant: the user's own tenant while the user is still in it. */
    const home =
      (await tenantRoleOf(this.#store.kv, user.id, user.id)) === undefined ? undefined : user.id
    return {
      sort: 'user',
      id: user.id,
      actor: user.displayName,
      credential: 'session',
      credentialId: resolved.hash.slice(0, 8),
      credentialHash: resolved.hash,
      session: { hash: resolved.hash, record: resolved.record },
      ...(matched === undefined ? {} : { appClient: matched }),
      ...(home === undefined ? {} : { homeTenant: home }),
      ...(resolved.slidMaxAge === undefined ? {} : { slidMaxAge: resolved.slidMaxAge }),
      ...this.#facts(request, options, matched !== undefined, origin)
    }
  }

  /** `Bearer` credential: personal token with the `pat_` prefix, else agent token. */
  async #bearer(token: string, facts: IClientFacts): Promise<IResolvedPrincipal> {
    /** Now. */
    const now = this.#clock()
    if (token.startsWith(IdentityHeader.patPrefix)) {
      /** Personal token. */
      const found = await readPersonalToken(this.#store.kv, token, now)
      /** Its user. */
      const user =
        found === undefined ? undefined : await readUser(this.#store.kv, found.record.user)
      if (found === undefined || user === undefined)
        return { sort: 'none', id: '', actor: '', ...facts }
      return {
        sort: 'user',
        id: user.id,
        actor: user.displayName,
        credential: 'personal-token',
        credentialId: found.record.id,
        credentialHash: found.hash,
        personalToken: found.record,
        homeTenant: found.record.tenant,
        ...facts
      }
    }
    /** Agent token. */
    const found = await readAgentToken(this.#store.kv, token, now)
    /** Its agent. */
    const agent =
      found === undefined ? undefined : await readAgent(this.#store.kv, found.record.agent)
    if (found === undefined || agent === undefined)
      return { sort: 'none', id: '', actor: '', ...facts }
    return {
      sort: 'agent',
      id: agent.id,
      actor: agent.title,
      credential: 'agent-token',
      credentialId: found.record.id,
      credentialHash: found.hash,
      agentToken: found.record,
      homeTenant: found.record.tenant,
      ...facts
    }
  }
}
