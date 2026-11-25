# part-plugin-workbench guide

## Session outcomes

When the transport meets a session problem, the `wb.session@1` event source emits an event and the blueprint handles it as metadata. A node holds one subscription per event name, so each outcome sits on its own node:

```json
{ "events": { "wb:session": { "handler": "part.set-state@1", "options": { "outcome": "ended" }, "args": { "path": "wb.session.ended", "value": true } } } }
```

- `ended`: the 5174 prefix answered a bodyless 404, or after `SCOPE_NOT_FOUND` `{api}/session` shows the project was replaced. The `wbf-session-ended@1` dialog opens from `wb.session.ended`; the page does not reload.
- `login-required`: `AUTH_REQUIRED` with `loginRoute` set before any successful answer; detail `{ outcome, to }`.
- `reauth-required`: `AUTH_REQUIRED` once the page is open.

Besides the outcome, the call still rejects with its coded error.

## Entering a page and submit buttons

Work to do when a page is entered is written with the node hook `wb.enter@1`:

```json
{ "hooks": [{ "as": "enter", "use": "wb.enter@1" }], "facets": { "events": { "hook:enter.enter": { "handler": "part.read@1", "args": { "resource": "cmd.blueprint.get@1" } } } } }
```

It emits `enter` once from an effect after the node mounts (detail `{ entered: true }`); development StrictMode emits it twice as React does, so a subscription that must run once writes `concurrency: 'exhaust'` or checks in its chain. The fragments' submit button subscriptions write `concurrency: 'exhaust'` and bind the button's `disabled` to `{ "$derive": "part.subscription.pending@1" }`, so repeated clicks during a run are dropped; value changes such as a select use `queue` and run one by one in order.

## Opening the editor in a new window

Page management and the canvas open in a new window. The chain has three steps: the first opens a blank window synchronously inside the click, and the address fetched afterwards is sent to that same window (the former `wb.tab-open@1`, `wb.tab-navigate@1` and `wb.tab-close@1` are removed):

```json
{ "concurrency": "exhaust",
  "handler": "part.window.open@1", "args": { "target": "_blank", "window": { "noopener": true } },
  "then": [
    { "handler": "cmd.editor.launch@1", "args": { "project": { "$route": "params.project" } } },
    { "handler": "part.window.navigate@1", "args": { "window": { "$origin": "window" }, "href": { "$previous": "url" } } }
  ],
  "catch": [
    { "when": { "$origin": "window" }, "handler": "part.window.close@1", "args": { "window": { "$origin": "window" } } },
    { "handler": "toast.show@1", "args": { "type": "error", "title": { "$error": "message" } } }
  ] }
```

`catch` is a two-step list: it closes the opened blank window (a blocked popup opened none, so `when` skips that step), then shows one error toast; the failure is also recorded in `page.run.launch`. Canvas buttons first run `part.window.open@1` (named target `studio-canvas-<session>`, `opener` kept) and hand the handle to `studio.canvas-open@1`. This package's source never calls `window.open` (a lint rule forbids it).

## Command errors

| Code | When | Original |
|---|---|---|
| `WORKBENCH_COMMAND_REJECTED` | coded refusal of the catalog | `cause` carries the server `source`, `code`, `message`, `path`, `issues` |
| `WORKBENCH_COMMAND_FAILED` | network failure, non-JSON, bodyless 5xx or 404 | `cause` is the original error |
| `WORKBENCH_COMMAND_ABORTED` | caller abort | native `AbortError`, `cause` is the reason |
| `WORKBENCH_COMMAND_TIMEOUT` | deadline reached | native `TimeoutError` |

With an unknown result the transport never resends; a new user action is a new dispatch with a new idempotency key.

## Asset addresses

Give `AssetUrlRewrite` to the `studioEditorPlugin` canvas sessions as `rewrite`: it collects asset hashes of a document or patch, asks `POST {api}/asset-urls` once for signed addresses, rewrites the references and returns the earliest expiry so the session replays before it.


## Configuring UI Locale

Workbench does not hardcode a locale; register `defineLocales({ default: 'zh-CN', supported: ['zh-CN', 'en'], persist: 'local' })` in your application plugin so all `wbf-*` fragments and error alerts render in the active locale.
