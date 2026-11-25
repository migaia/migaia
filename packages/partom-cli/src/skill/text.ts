/** Fixed text of the generated skill; stable so equal contracts give byte-identical output. */
export const SkillText = {
  header: [
    '# Part catalog commands',
    '',
    'Every catalog change goes through a command exit. Send `POST` with the JSON body `{ "input": { … } }`:',
    '',
    '- service level: `POST /cmd/<name>`',
    '- tenant level: `POST /t/<tenant>/cmd/<name>`',
    '- workspace and project level: `POST /t/<tenant>/w/<workspace>/cmd/<name>` (project commands put the project id in `input.project`)',
    '',
    'Write commands that keep idempotency records need `input.idempotencyKey` (8–128 characters of `[A-Za-z0-9_-]`); a repeat with the same key and input returns the first answer.',
    'Success is `200 { "ok": true, "output": … }`; a refusal is `{ "error": { "source": "part.catalog", "code", "message" }, "issues"? }`.',
    'Never send `authorKind` or `provenance`: the server records who called.',
    ''
  ].join('\n'),
  kind: 'kind',
  level: 'level',
  exit: 'exit',
  requires: 'requires',
  agent: 'agents',
  yes: 'allowed',
  no: 'humans only',
  cliOnly: 'server command line only (`part-catalog bootstrap`)',
  input: 'Input',
  output: 'Output',
  examples: 'Examples'
} as const
