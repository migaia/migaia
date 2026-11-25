import type { IAsset } from '@migaia/part-contract/commands'
import type { IAssetRecord } from './records.ts'
import type { ICatalogKv } from './store.ts'
import { StoreKey } from './text.ts'

/** Accepted asset types with their content type, size class and file-head signature check. */
export const AssetType = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  woff2: 'font/woff2',
  woff: 'font/woff',
  ttf: 'font/ttf',
  otf: 'font/otf',
  mp4: 'video/mp4',
  webm: 'video/webm'
} as const
export type AssetType = keyof typeof AssetType

/** Size limits in bytes: images and fonts 20 MB, videos 200 MB. */
export const AssetLimit = { image: 20 * 1024 * 1024, video: 200 * 1024 * 1024 } as const

/** Text of `count` bytes at `at`. */
function ascii(bytes: Uint8Array, at: number, count: number): string {
  return String.fromCharCode(...bytes.subarray(at, at + count))
}

/**
 * Type of an asset by its file head; undefined for anything else (SVG and text included). Reads at
 * most the first 12 bytes.
 */
export function sniffAsset(bytes: Uint8Array): AssetType | undefined {
  if (bytes[0] === 0x89 && ascii(bytes, 1, 3) === 'PNG') return 'png'
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg'
  if (ascii(bytes, 0, 4) === 'GIF8') return 'gif'
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return 'webp'
  if (ascii(bytes, 4, 4) === 'ftyp') {
    /** Major brand. */
    const brand = ascii(bytes, 8, 4)
    return brand === 'avif' || brand === 'avis' ? 'avif' : 'mp4'
  }
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3)
    return 'webm'
  if (ascii(bytes, 0, 4) === 'wOF2') return 'woff2'
  if (ascii(bytes, 0, 4) === 'wOFF') return 'woff'
  if (ascii(bytes, 0, 4) === 'OTTO') return 'otf'
  if (
    (bytes[0] === 0 && bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0) ||
    ascii(bytes, 0, 4) === 'true'
  )
    return 'ttf'
  return undefined
}

/** Size limit of a type. */
export function limitOf(type: AssetType): number {
  return type === 'mp4' || type === 'webm' ? AssetLimit.video : AssetLimit.image
}

/** Big-endian 16-bit value. */
function be16(bytes: Uint8Array, at: number): number {
  return ((bytes[at] ?? 0) << 8) | (bytes[at + 1] ?? 0)
}

/** Little-endian 16-bit value. */
function le16(bytes: Uint8Array, at: number): number {
  return (bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8)
}

/** Width and height of a JPEG from its first frame header; linear in the header bytes walked. */
function jpegSize(bytes: Uint8Array): { width: number; height: number } | undefined {
  /** Marker cursor. */
  let at = 2
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) return undefined
    /** Marker. */
    const marker = bytes[at + 1] as number
    if (marker >= 0xc0 && marker <= 0xc3)
      return { height: be16(bytes, at + 5), width: be16(bytes, at + 7) }
    at += 2 + be16(bytes, at + 2)
  }
  return undefined
}

/** Image dimensions read from the file head only; fonts, videos and AVIF have none recorded. */
export function imageSize(
  type: AssetType,
  bytes: Uint8Array
): { width: number; height: number } | undefined {
  if (type === 'png')
    return {
      width: ((bytes[16] ?? 0) << 24) | ((bytes[17] ?? 0) << 16) | be16(bytes, 18),
      height: ((bytes[20] ?? 0) << 24) | ((bytes[21] ?? 0) << 16) | be16(bytes, 22)
    }
  if (type === 'gif') return { width: le16(bytes, 6), height: le16(bytes, 8) }
  if (type === 'jpeg') return jpegSize(bytes)
  if (type === 'webp' && ascii(bytes, 12, 4) === 'VP8X')
    return {
      width: 1 + (le16(bytes, 24) | ((bytes[26] ?? 0) << 16)),
      height: 1 + (le16(bytes, 27) | ((bytes[29] ?? 0) << 16))
    }
  return undefined
}

/** Output form of a record. */
export function assetOutput(record: IAssetRecord): IAsset {
  /** Record without the hash and delete mark. */
  const { hash, deleted: _deleted, ...rest } = record
  return { id: hash, ...rest }
}

/**
 * Deletes a tenant asset's bytes when no undeleted record, no snapshot and no usage key refers to
 * it; three key reads plus one bounded scan.
 */
export async function collectBlob(kv: ICatalogKv, tenant: string, hash: string): Promise<boolean> {
  if (((await kv.json<number>(StoreKey.org.assetHolders(tenant, hash))) ?? 0) > 0) return false
  if (((await kv.json<number>(StoreKey.org.assetSnapRef(tenant, hash))) ?? 0) > 0) return false
  if ((await kv.scan(StoreKey.org.usagePrefix(tenant, `asset:${hash}`), { limit: 1 })).length > 0)
    return false
  await kv.removeBytes(StoreKey.org.assetBlob(tenant, hash))
  return true
}

/** Adds to the holder counter of an asset. */
export async function addHolder(
  kv: ICatalogKv,
  tenant: string,
  hash: string,
  delta: 1 | -1
): Promise<void> {
  /** Key. */
  const key = StoreKey.org.assetHolders(tenant, hash)
  await kv.put(key, Math.max(0, ((await kv.json<number>(key)) ?? 0) + delta))
}
