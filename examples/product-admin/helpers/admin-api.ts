/**
 * Address of the back office API every resource and effect of this project requests. A project
 * names its backend by full address; this one is the sample backend of a local Tianshu service on
 * its default port. Demo seeding replaces it with the address of the service that seeds the Demo.
 */
import { defineHelper } from '@migaia/part-host'

/** Base address of the back office API, without a trailing slash. */
export const ADMIN_API = 'http://127.0.0.1:4100/demo/admin'

export default defineHelper({})
