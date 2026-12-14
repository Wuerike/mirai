import { build } from 'esbuild'

export const nodeBuildOptions = {
  entryPoints: { 'desktop/preload': 'apps/desktop/src/preload.ts', 'desktop/main': 'apps/desktop/src/main.ts', 'service/prepare-root': 'apps/service/src/workspaces/prepare-root.ts', 'service/main': 'apps/service/src/main.ts' },
  outdir: 'dist', outExtension: { '.js': '.cjs' }, bundle: true,
  platform: 'node', target: 'node24', external: ['@github/copilot-sdk','electron','@lydell/node-pty','@anthropic-ai/claude-agent-sdk','@duckdb/node-api'], sourcemap: true,
}

if (import.meta.main) await build(nodeBuildOptions)
