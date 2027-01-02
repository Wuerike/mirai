import { existsSync, globSync, readFileSync } from 'node:fs'
import { basename, dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { skillMetadataErrors } from './skill-metadata.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const scripts = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).scripts
const files = globSync([
  'AGENTS.md',
  '.agents/skills/mirai-*/SKILL.md',
  'docs/development/**/*.md',
], { cwd: root }).map(file => resolve(root, file))

const documents = new Map(files.map(file => [file, readFileSync(file, 'utf8')]))
const links = new Map()
const anchors = new Map()
let errors = 0

// Os guias usam títulos ATX e links Markdown inline com caminhos relativos.
function headings(file) {
  if (anchors.has(file)) return anchors.get(file)
  const ids = new Set()
  const source = documents.get(file) ?? readFileSync(file, 'utf8')
  for (const [, title] of source.matchAll(/^#{1,6}[ \t]+(.+)$/gm)) {
    const slug = title.toLowerCase().replace(/[^\p{L}\p{M}\p{N} _-]/gu, '').replaceAll(' ', '-')
    let id = slug
    for (let i = 1; ids.has(id); i++) id = `${slug}-${i}`
    ids.add(id)
  }
  anchors.set(file, ids)
  return ids
}

function report(file, message, index) {
  const line = index === undefined ? '' : `:${documents.get(file).slice(0, index).split('\n').length}`
  console.error(`${relative(root, file)}${line} — ${message}`)
  errors++
}

for (const [file, source] of documents) {
  if (basename(file) === 'SKILL.md') {
    for (const message of skillMetadataErrors(source, basename(dirname(file)))) report(file, message)
  }
  const targets = new Set()
  links.set(file, targets)
  for (const match of source.matchAll(/\]\(([^)\s]+)\)/g)) {
    const href = match[1]
    if (/^(?:[a-z]+:|\/\/)/i.test(href)) continue
    const [path, fragment] = href.split('#')
    const target = path ? resolve(dirname(file), decodeURIComponent(path)) : file
    targets.add(target)
    if (!existsSync(target)) {
      report(file, `Destino ausente — ${href}`, match.index)
    } else if (fragment && target.endsWith('.md') && !headings(target).has(decodeURIComponent(fragment))) {
      report(file, `Seção ausente — ${href}`, match.index)
    }
  }

  // Verifique também os comandos dos roteiros, sem executar o shell.
  for (const match of source.matchAll(/\bapps\/desktop\/test\/[\w.,{}-]+\.mjs\b/g)) {
    const group = match[0].match(/\{([^}]+)\}/)
    const paths = group ? group[1].split(',').map(name => match[0].replace(group[0], name)) : [match[0]]
    for (const path of paths) {
      if (!existsSync(resolve(root, path))) report(file, `Teste ausente — ${path}`, match.index)
    }
  }
  for (const match of source.matchAll(/\bnpm run ([\w:-]+)/g)) {
    if (!Object.hasOwn(scripts, match[1])) report(file, `Script ausente — ${match[1]}`, match.index)
  }
}

const reachable = new Set([resolve(root, 'AGENTS.md')])
for (const file of reachable) {
  for (const target of links.get(file) ?? []) reachable.add(target)
}
for (const file of files) {
  if (!reachable.has(file)) report(file, 'Guia sem caminho a partir de AGENTS.md')
}

if (errors) process.exitCode = 1
else console.log(`Documentação verificada em ${files.length} arquivos.`)
