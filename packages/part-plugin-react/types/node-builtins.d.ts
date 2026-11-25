/**
 * Minimal `node:path` declaration for `@migaia/part-plugin-react/codegen` without overriding
 * `host-globals.d.ts`.
 */
declare module 'node:path' {
  export function dirname(path: string): string
  export function join(...paths: string[]): string
  export function relative(from: string, to: string): string
}
