import { build } from 'esbuild'
await build({
  entryPoints: { 'desktop/main': 'apps/desktop/src/main.ts', 'service/main': 'apps/service/src/main.ts' },
  outdir: 'dist', outExtension: { '.js': '.cjs' }, bundle: true,
  platform: 'node', target: 'node24', external: ['electron'], sourcemap: true,
})
