/**
 * Minimal ambient declarations for the Node built-ins the viz unit tests use.
 *
 * The frontend has no `@types/node` dependency on purpose (the app never runs
 * in Node), so this shim types only the handful of functions the guard test
 * needs. It is scoped to tests and is not imported by app code.
 */

declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string
  export function readdirSync(path: string): string[]
}

declare module 'node:path' {
  export function dirname(path: string): string
  export function join(...parts: string[]): string
}

declare module 'node:url' {
  export function fileURLToPath(url: string | URL): string
}
