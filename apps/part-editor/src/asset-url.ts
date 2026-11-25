/**
 * Signed draft asset addresses for the canvas and Preview windows (they send no cookie). A token is
 * the synthetic IV and the AES-256-GCM ciphertext of the scope, the asset hash, the editor session,
 * the preview origin and the expiry; keys come from the app client credential through HKDF, so
 * addresses survive restarts and only rotating the credential invalidates them. Nothing is stored.
 */
import { SigningText } from './text.ts'

/** Plain fields of one token. */
export type IAssetClaim = {
  readonly tenant: string
  readonly workspace: string
  readonly project: string
  readonly hash: string
  readonly session: string
  readonly origin: string
  /** Expiry, milliseconds since the epoch. */
  readonly expiresAt: number
}

/** Synthetic IV length in bytes (96 bits). */
const IV_BYTES = 12
/** One hour in milliseconds. */
const HOUR = 3_600_000

/** Expiry of addresses issued at `now`: the next full hour plus one hour. */
export function expiryOf(now: number): number {
  return (Math.floor(now / HOUR) + 2) * HOUR
}

/** UTF-8 bytes. */
function utf8(text: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(text)
}

/** Base64url without padding. */
function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url')
}

/** True for a well-formed claim. */
function isClaim(value: unknown): value is IAssetClaim {
  /** Record view. */
  const claim = value as Record<string, unknown> | null
  return (
    typeof claim === 'object' &&
    claim !== null &&
    ['tenant', 'workspace', 'project', 'hash', 'session', 'origin'].every(
      (key) => typeof claim[key] === 'string'
    ) &&
    typeof claim.expiresAt === 'number'
  )
}

/** Issues and opens signed asset tokens; keys are derived once from the credential. */
export class AssetSigner {
  /** AES-256-GCM key and HMAC nonce key. */
  readonly #keys: Promise<{ readonly encrypt: CryptoKey; readonly nonce: CryptoKey }>

  /** Derives the keys from the app client credential (HKDF-SHA256, fixed salt and info). */
  constructor(credential: string) {
    this.#keys = deriveKeys(credential)
  }

  /** Token of one claim; the same claim gives the same token (deterministic IV). */
  async issue(claim: IAssetClaim): Promise<string> {
    /** Keys. */
    const keys = await this.#keys
    /** Plaintext. */
    const plain = utf8(JSON.stringify(claim))
    /** Synthetic IV: first 96 bits of HMAC-SHA256 over the plaintext. */
    const iv = new Uint8Array(await crypto.subtle.sign('HMAC', keys.nonce, plain)).slice(
      0,
      IV_BYTES
    )
    /** Ciphertext with tag. */
    const sealed = new Uint8Array(
      await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, keys.encrypt, plain)
    )
    /** Token bytes. */
    const token = new Uint8Array(IV_BYTES + sealed.length)
    token.set(iv)
    token.set(sealed, IV_BYTES)
    return toBase64Url(token)
  }

  /** Claim of a token, or undefined when malformed, forged or expired at `now`. */
  async open(token: string, now: number): Promise<IAssetClaim | undefined> {
    try {
      /** Token bytes. */
      const bytes = new Uint8Array(Buffer.from(token, 'base64url'))
      if (bytes.length <= IV_BYTES) return undefined
      /** Keys. */
      const keys = await this.#keys
      /** Plaintext. */
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: bytes.slice(0, IV_BYTES) },
        keys.encrypt,
        bytes.slice(IV_BYTES)
      )
      /** Claim. */
      const claim = JSON.parse(new TextDecoder().decode(plain)) as unknown
      return isClaim(claim) && claim.expiresAt > now ? claim : undefined
    } catch {
      // A token that does not decrypt is simply not an address; it gets the 404 page.
      return undefined
    }
  }
}

/** HKDF-SHA256 master key, then the encryption and nonce sub-keys. */
async function deriveKeys(credential: string): Promise<{ encrypt: CryptoKey; nonce: CryptoKey }> {
  /** Input key material. */
  const input = await crypto.subtle.importKey('raw', utf8(credential), 'HKDF', false, [
    'deriveBits'
  ])
  /** Master key bits. */
  const master = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: utf8(SigningText.salt),
      info: utf8(SigningText.masterInfo)
    },
    input,
    256
  )
  /** Master as HKDF key. */
  const masterKey = await crypto.subtle.importKey('raw', master, 'HKDF', false, ['deriveKey'])
  return {
    encrypt: await crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: new Uint8Array(0),
        info: utf8(SigningText.encryptInfo)
      },
      masterKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    ),
    nonce: await crypto.subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: utf8(SigningText.nonceInfo) },
      masterKey,
      { name: 'HMAC', hash: 'SHA-256', length: 256 },
      false,
      ['sign']
    )
  }
}
