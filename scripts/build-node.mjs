import { createHash } from 'node:crypto'
import { cp, readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { build } from 'esbuild'

export const nodeBuildOptions = {
  entryPoints: {
    'desktop/preload': 'apps/desktop/src/preload.ts', 'desktop/main': 'apps/desktop/src/main.ts',
    'desktop/helper':'apps/desktop/src/updates/worker.mjs',
    'service/prepare-root': 'apps/service/src/workspaces/prepare-root.ts', 'service/main': 'apps/service/src/main.ts',
  },
  // The UMD entry passes require as a parameter, hiding relative imports from esbuild.
  alias: { 'jsonc-parser': 'jsonc-parser/lib/esm/main.js' },
  outdir: 'dist', outExtension: { '.js': '.cjs' }, bundle: true,
  platform: 'node', target: 'node24', external: ['electron','@lydell/node-pty','@duckdb/node-api'], sourcemap: true,
}

export function buildLinuxUpdate(outfile) {
  return build({
    outfile, bundle:true, platform:'node', target:'node24',
    banner:{ js:'#!/opt/mirai/resources/runtimes/linux-x64/bin/node' },
    stdin:{ resolveDir:process.cwd(), contents:`
      import { linuxMain } from './apps/desktop/packaging/installers/linux-update.mjs'
      linuxMain().catch(() => { process.exitCode = 1 })
    ` },
  })
}

if (import.meta.main) {
  await cp('apps/desktop/packaging/icons', 'dist/desktop/icons', {recursive:true})
  const runtime='dist/service/acpx-runtime.mjs'
  const requireService=createRequire(new URL('../apps/service/package.json',import.meta.url))
  await build({
    entryPoints:[requireService.resolve('acpx/runtime')], outfile:runtime,
    bundle:true, format:'esm', platform:'node', target:'node24',
  })
  const assets=[`// acpx-runtime ${createHash('sha256').update(await readFile(runtime)).digest('hex')}`]
  for(const agent of ['codex','claude']){
    const outfile=`dist/service/${agent}-acp.mjs`
    await build({entryPoints:[`scripts/${agent}-acp-entry.mjs`],alias:nodeBuildOptions.alias,outfile,bundle:true,format:'esm',platform:'node',target:'node24'})
    assets.push(`// ${agent}-acp ${createHash('sha256').update(await readFile(outfile)).digest('hex')}`)
  }
  const { 'service/main':service, ...desktopEntries }=nodeBuildOptions.entryPoints
  await build({...nodeBuildOptions,entryPoints:desktopEntries})
  // The desktop compares the main bundle to decide whether it must replace a running service.
  await build({...nodeBuildOptions,entryPoints:{'service/main':service},
    banner:{js:assets.join('\n')}})
  if (process.platform === 'linux') await buildLinuxUpdate('dist/desktop/linux-update.cjs')
}
