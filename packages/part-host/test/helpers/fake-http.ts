/** Minimal Node HTTP request/response doubles for dev-server middleware tests. */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'

/** Response double recording status, headers and body. */
export type IFakeResponse = {
  statusCode: number
  readonly headers: Record<string, string>
  body?: string
  /** Resolves once `end` is called. */
  readonly ended: Promise<void>
}

/** Creates a response double and the `ServerResponse` view handed to the code under test. */
export function fakeResponse(): { readonly fake: IFakeResponse; readonly res: ServerResponse } {
  /** Promise settled when the response ends. */
  const ended = Promise.withResolvers<void>()
  /** Recorded response state. */
  const fake: IFakeResponse = { statusCode: 0, headers: {}, ended: ended.promise }
  /** Minimal `ServerResponse` surface. */
  const res = {
    set statusCode(value: number) {
      fake.statusCode = value
    },
    setHeader: (name: string, value: string) => {
      fake.headers[name] = value
    },
    end: (body: string) => {
      fake.body = body
      ended.resolve()
    }
  }
  return { fake, res: res as unknown as ServerResponse }
}

/** Request stream yielding `chunks`, with optional `method` and `url`. */
export function fakeRequest(
  chunks: readonly (string | Buffer)[],
  method?: string,
  url?: string
): IncomingMessage {
  /** Readable body stream carrying the request line fields. */
  const stream = Readable.from(chunks) as unknown as { method?: string; url?: string }
  stream.method = method
  stream.url = url
  return stream as unknown as IncomingMessage
}
