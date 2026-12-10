import { build } from 'esbuild'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const scenario = process.argv[2]
if (scenario !== 'codex-chat') throw Error('Cenário desconhecido: ' + scenario)
const outfile = resolve('dist/live/codex-chat.cjs')
await build({ entryPoints:['tests/live/codex-chat.ts'], outfile, platform:'node', target:'node24', bundle:true, external:['@playwright/test','electron'] })
await import(pathToFileURL(outfile).href)
