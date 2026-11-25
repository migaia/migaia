/**
 * Ahooks `useWebSocket` hook unit (`plugins/hooks-ahooks/hooks/use-web-socket.ts`, `parts R5` +
 * D5). Wraps `ahooks@3.11.0` `useWebSocket` in manual mode by default so headless tests never fail
 * on closed/unreachable sockets unless `enabled: true` is explicitly configured.
 */
import { useWebSocket as useAhooksWebSocket } from 'ahooks'
import { useCallback, useRef } from 'react'
import { defineHook } from '@migaia/part-host'

/** Arguments accepted by `useWebSocket`. */
export type IAhooksWebSocketArgs = {
  /** WebSocket endpoint URL (`ws://` or `wss://`). */
  readonly url?: string
  /** Auto-connect only when explicitly `true` (default manual mode avoids headless socket failures). */
  readonly enabled?: boolean
  /** Explicit override forcing manual connection mode even when `enabled` is `true`. */
  readonly manual?: boolean
  /** Maximum automatic reconnect attempts (default `0`). */
  readonly reconnectLimit?: number
  /** Delay between reconnect attempts in milliseconds (default `3000`). */
  readonly reconnectInterval?: number
  /** Optional WebSocket sub-protocols. */
  readonly protocols?: string | string[]
}

/** Result returned by `useWebSocket`. */
export type IAhooksWebSocketResult = {
  /** Current WebSocket readyState (`0` Connecting, `1` Open, `2` Closing, `3` Closed). */
  readonly readyState: number
  /** Most recently received WebSocket `MessageEvent`, if any. */
  readonly latestMessage: MessageEvent | undefined
  /** Sends a text or binary payload over the active WebSocket connection. */
  readonly sendMessage: (message: string | Blob | BufferSource) => void
  /** Opens the WebSocket connection manually. */
  readonly connect: () => void
  /** Closes the WebSocket connection manually. */
  readonly disconnect: () => void
}

/**
 * Wraps ahooks `useWebSocket` in safe manual-by-default mode returning `{ readyState,
 * latestMessage, sendMessage, connect, disconnect }`.
 */
export function useWebSocket(args?: IAhooksWebSocketArgs): IAhooksWebSocketResult {
  /** Normalized WebSocket URL (empty string when omitted). */
  const url = typeof args?.url === 'string' ? args.url : ''
  /** Latest URL kept in a ref so manual `connect` validates before opening. */
  const urlRef = useRef(url)
  urlRef.current = url
  /** True only when `enabled === true`, not forced manual, and a non-empty URL is configured. */
  const shouldAutoConnect = args?.enabled === true && args?.manual !== true && url.length > 0

  /** Underlying ahooks WebSocket controller result. */
  const ws = useAhooksWebSocket(url, {
    manual: !shouldAutoConnect,
    reconnectLimit: args?.reconnectLimit ?? 0,
    reconnectInterval: args?.reconnectInterval,
    protocols: args?.protocols
  })

  /** Safe manual connect action guarding against empty URLs or missing WebSocket globals. */
  const connect = useCallback(() => {
    if (urlRef.current.length === 0 || typeof WebSocket === 'undefined') return
    ws.connect()
  }, [ws.connect])

  /** Safe manual disconnect action. */
  const disconnect = useCallback(() => {
    ws.disconnect()
  }, [ws.disconnect])

  /** Safe message sender forwarding to ahooks `sendMessage`. */
  const sendMessage = useCallback(
    (message: string | Blob | BufferSource) => {
      ws.sendMessage(message)
    },
    [ws.sendMessage]
  )

  return {
    readyState: ws.readyState,
    latestMessage: ws.latestMessage,
    sendMessage,
    connect,
    disconnect
  }
}

export default defineHook({
  use: 'useWebSocket',
  args: {
    url: 'string',
    enabled: 'boolean',
    manual: 'boolean',
    reconnectLimit: 'number',
    reconnectInterval: 'number'
  },
  result: {
    readyState: 'number',
    latestMessage: 'any',
    sendMessage: 'any',
    connect: 'any',
    disconnect: 'any'
  }
})
