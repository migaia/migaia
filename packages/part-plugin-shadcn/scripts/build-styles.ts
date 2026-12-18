/** Writes `src/theme.css` from the style units in `src/styles`. Run after editing a unit. */
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderPluginStyles } from '@migaia/part-host'

/** Package root. */
const root = join(dirname(fileURLToPath(import.meta.url)), '..')

writeFileSync(join(root, 'src/theme.css'), renderPluginStyles(root, 'shadcn', 'src/styles'))
