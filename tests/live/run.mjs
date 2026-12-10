import { build } from 'esbuild'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const scenario = process.argv[2]
if (!['agent-files','codex-chat','workspace-wsl','platforms','lifecycle'].includes(scenario)) throw Error('Cenário desconhecido: ' + scenario)
const outfile = resolve('dist/live/'+scenario+'.cjs')
await build({ entryPoints:['tests/live/'+scenario+'.ts'], outfile, platform:'node', target:'node24', bundle:true, external:['@playwright/test','electron'] })
await import(pathToFileURL(outfile).href)
