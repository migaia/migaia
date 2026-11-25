# @migaia/part-plugin-shadcn

[中文](./README.md) · [User guide](./USEGUIDE.en.md)

All 66 shadcn/ui components, split into 312 fine-grained parts for part hosts to compose in blueprints. Every official sub-component (for example the Trigger, Content, Header and Title of `Dialog`) is a part of its own, and every variant, size and state is a prop. Chart, Combobox, Data Table, Date Picker, Command Dialog and the default confirm dialog are fragments you copy inline and take apart. There are no block parts: composition only happens in fragments.

- The implementation follows the Radix version of shadcn; focus, keyboard and aria come from Radix.
- No Tailwind: styling is a stylesheet that only reads theme tokens. Light is the default; `prefers-color-scheme: dark` or `data-theme="dark"` on the root switches to dark.
- Components with heavy dependencies (Calendar, Carousel, Command, Code Block, Drawer, Input OTP, Resizable, Toast) live in sub-entries that load when a page first renders one of their parts.

## Getting started

```ts
import { createPartHost } from '@migaia/part-host'
import { domPlugin } from '@migaia/part-plugin-dom'
import { reactPlugin } from '@migaia/part-plugin-react'
import { shadcnPlugin } from '@migaia/part-plugin-shadcn'

const host = await createPartHost({ plugins: [domPlugin(), reactPlugin(), shadcnPlugin()] })
```

Blueprints use the parts as nodes; controlled state binds to page state and events subscribe to effects:

```json5
{ tag: 'dialog-root@1', facets: { props: { open: { $state: 'page.inviteOpen' } },
    events: { 'open-change': { handler: 'part.set-state@1', args: { path: 'page.inviteOpen', value: { $event: 'open' } } } } },
  children: [
    { tag: 'dialog-trigger@1', facets: { props: { text: 'Invite', variant: 'outline' } } },
    { tag: 'dialog-content@1', children: [
      { tag: 'dialog-header@1', children: [{ tag: 'dialog-title@1', facets: { props: { text: 'Invite a member' } } }] },
      { tag: 'dialog-footer@1', children: [{ tag: 'button@1', facets: { props: { text: 'Send' } } }] } ] } ] }
```

## Options

| Option | Default | Effect |
|---|---|---|
| `styles` | `'inject'` | Puts the stylesheet into the host document once (`<style data-part-ui-styles>`); with `'none'` the app places the exported `shadcnStyles` |
| `components` | all | Registers only the listed components; parts a fragment uses come with the fragment |
| `subpaths` | all | Loads only the listed sub-entries; `[]` loads none |

Overlay content parts (`alert-dialog-content`, `dialog-content`, `sheet-content`, `drawer-content`, `popover-content`) and `confirm-dialog@1` accept `dismiss: { escape?: boolean, outside?: boolean }` to configure dismissal (confirm dialogs close on Escape or cancel by default and ignore overlay clicks); `toaster@1` and `toast.show@1` expose `duration`, `closeButton`, `swipeDirections`, and `dismissible` for toast dismissal. The full component-to-part table, event names, theme tokens, dismissal options, and confirm dialog protocol are in the [user guide](./USEGUIDE.en.md).
