import type { SessionApp } from '@migaia/part-contract/commands'
import type { ICatalogKv } from '../store.ts'
import { StoreKey } from '../text.ts'
import { randomSecret, sha256Hex } from './crypto.ts'

/** Stored app client credential. */
export type IAppClientRecord = { readonly app: SessionApp; readonly createdAt: string }

/** Creates an app client credential; the secret is returned once and only its hash is stored. */
export async function createAppClient(
  tx: ICatalogKv,
  app: SessionApp,
  at: string
): Promise<string> {
  /** Secret. */
  const secret = randomSecret()
  await tx.put(StoreKey.identity.appClient(sha256Hex(secret)), {
    app,
    createdAt: at
  } satisfies IAppClientRecord)
  return secret
}

/** App of a valid app client credential, or undefined. */
export async function appOfClient(tx: ICatalogKv, secret: string): Promise<SessionApp | undefined> {
  return (await tx.json<IAppClientRecord>(StoreKey.identity.appClient(sha256Hex(secret))))?.app
}
