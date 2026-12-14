import { build } from 'esbuild'

export const nodeBuildOptions = {
  entryPoints: {
    'desktop/preload': 'apps/desktop/src/preload.ts', 'desktop/main': 'apps/desktop/src/main.ts',
    'desktop/helper':'apps/desktop/src/updates/worker.mjs',
    'service/prepare-root': 'apps/service/src/workspaces/prepare-root.ts', 'service/main': 'apps/service/src/main.ts',
  },
  outdir: 'dist', outExtension: { '.js': '.cjs' }, bundle: true,
  platform: 'node', target: 'node24', external: ['@github/copilot-sdk','electron','@lydell/node-pty','@anthropic-ai/claude-agent-sdk','@duckdb/node-api'], sourcemap: true,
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
  await build(nodeBuildOptions)
  if (process.platform === 'linux') await buildLinuxUpdate('dist/desktop/linux-update.cjs')
}
