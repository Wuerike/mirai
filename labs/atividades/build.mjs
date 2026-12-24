import { build } from 'esbuild'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const out = new URL('../../dist/lab-atividades/', import.meta.url)
const {outputFiles} = await build({
  entryPoints: [fileURLToPath(new URL('index.tsx', import.meta.url))],
  outdir: fileURLToPath(out), write: false, bundle: true, minify: true,
  jsx: 'automatic', loader: {'.svg':'dataurl', '.woff2':'dataurl'},
})
const source = extension => outputFiles.find(file => file.path.endsWith(extension)).text
const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Atividade em destaque · Laboratório Mirai</title>
<style>${source('.css')}</style>
</head>
<body><div id="lab"></div><script>${source('.js').replaceAll('</script', '<\\/script')}</script></body>
</html>`
await mkdir(out, {recursive:true})
const page = new URL('index.html',out)
await writeFile(page,html)
console.log(fileURLToPath(page))
