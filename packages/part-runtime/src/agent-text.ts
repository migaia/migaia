/**
 * Fixed strings and tables of the page agent snapshot (`agent.ts`). Agents read the snapshot text,
 * so its marks and labels stay stable.
 */

/** Roles a snapshot reports for elements without a `role` attribute. */
export const AgentRole = {
  /** Native or declared button. */
  button: 'button',
  /** Anchor with `href`. */
  link: 'link',
  /** Text input or text area. */
  textbox: 'textbox',
  /** Checkbox input. */
  checkbox: 'checkbox',
  /** Native select. */
  combobox: 'combobox'
} as const

/** Snapshot constants. */
export const AgentText = {
  /** Longest accessible name kept, in UTF-16 code units. */
  maxNameLength: 200,
  /** Mark after the value of a disabled node. */
  disabledMark: '(disabled)',
  /** Label before the list of actions in a text line. */
  actionsLabel: 'actions:',
  /** Subject named in a refused snapshot. */
  snapshotSubject: 'snapshot',
  /** Plain wrapper tags whose first child names the node. */
  wrapperTags: new Set(['DIV', 'SPAN']) as ReadonlySet<string>,
  /** Tags whose current value a snapshot reports. */
  valueTags: new Set(['INPUT', 'TEXTAREA', 'SELECT']) as ReadonlySet<string>,
  /** Roles implied by tags other than `INPUT` and `A`. */
  tagRoles: {
    BUTTON: AgentRole.button,
    TEXTAREA: AgentRole.textbox,
    SELECT: AgentRole.combobox
  } as Readonly<Record<string, string>>
} as const
