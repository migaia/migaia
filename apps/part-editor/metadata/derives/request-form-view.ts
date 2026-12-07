/**
 * Request form of the Data tab (`data-testid="request-form"`): the resources a request may be
 * written to, the editor-written requests it can reopen, the methods, and the typed fields with the
 * resource and method defaulted.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { REQUEST_NEW, requestPicks } from '../helpers/resource-request.ts'
import { studioMessages } from '../messages/studio.ts'
import type { ISelectOption, IState } from '../types.ts'

/** Methods offered by the form; the host accepts the same set. */
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const

/** Projects the typed request fields over the scanned project. */
export function computeRequestFormView(stores: {
  readonly project: { readonly state: IState | undefined }
  readonly ui: {
    readonly locale?: 'en' | 'zh'
    readonly requestPick: string
    readonly requestResource: string
    readonly requestOp: string
    readonly requestMethod: string
    readonly requestPath: string
    readonly requestParams: string
    readonly requestRead: boolean
    readonly requestError: string
  }
}) {
  /** Localized message catalog. */
  const catalog = studioMessages[normalizeUiLocale(stores.ui.locale)]
  /** Resources of the project. */
  const resources: ISelectOption[] = (stores.project.state?.units ?? [])
    .filter((u) => u.kind === 'resource')
    .map((u) => ({ value: u.id, label: u.id }))
  /** Requests the form can reopen, after the new-request entry. */
  const picks: ISelectOption[] = [
    { value: REQUEST_NEW, label: catalog.requestNew },
    ...requestPicks(stores.project.state).map((key) => ({ value: key, label: key }))
  ]
  /** Typed resource while it still exists, else the first resource. */
  const resource = resources.some((r) => r.value === stores.ui.requestResource)
    ? stores.ui.requestResource
    : (resources[0]?.value ?? '')
  return {
    showForm: resources.length > 0,
    resources,
    picks,
    methods: METHODS.map((m): ISelectOption => ({ value: m, label: m })),
    pick: stores.ui.requestPick === '' ? REQUEST_NEW : stores.ui.requestPick,
    resource,
    op: stores.ui.requestOp,
    method: stores.ui.requestMethod === '' ? 'GET' : stores.ui.requestMethod,
    path: stores.ui.requestPath,
    params: stores.ui.requestParams,
    read: stores.ui.requestRead,
    error: stores.ui.requestError
  }
}

export default defineDerive({
  reads: [
    'project.state',
    'ui.locale',
    'ui.requestPick',
    'ui.requestResource',
    'ui.requestOp',
    'ui.requestMethod',
    'ui.requestPath',
    'ui.requestParams',
    'ui.requestRead',
    'ui.requestError'
  ],
  compute: 'computeRequestFormView'
})
