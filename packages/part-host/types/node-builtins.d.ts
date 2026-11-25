/**
 * Minimal Node builtin declarations for `@migaia/part-host/codegen` without overriding
 * `host-globals.d.ts`.
 */
declare module 'node:fs' {
  export function existsSync(path: string): boolean
  export function mkdirSync(path: string, options?: { recursive?: boolean }): string | undefined
  export function readdirSync(path: string): string[]
  export function readFileSync(path: string, encoding: 'utf8'): string
  export function statSync(path: string): { isDirectory(): boolean }
  export function writeFileSync(path: string, data: string): void
}

declare module 'node:path' {
  export function dirname(path: string): string
  export function join(...paths: string[]): string
  export function relative(from: string, to: string): string
}
