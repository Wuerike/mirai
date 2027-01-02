import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import postcss from 'postcss'
import selectors from 'postcss-selector-parser'
import ts from 'typescript'

const controls = new Map(Object.entries({
  Button: 'button', IconButton: 'button', MenuItem: 'button', MenuOption: 'button',
  Input: 'input', Check: 'input', Textarea: 'textarea', Select: 'select',
}))
const classes = new Set(['primary', 'danger', 'icon-button', 'ghost-button', 'link-button', 'request-option'])
const appearance = /^(?:background|border|color|fill|stroke|outline|font|line-height|padding|gap|(?:row|column)-gap|box-shadow|(?:min-|max-)?(?:height|block-size)|--control|--button-content-gap|--group-padding)(?:-|$)/
const width = /^(?:min-|max-)?(?:width|inline-size)$/

// Inclua os marcadores funcionais usados no JSX, mesmo quando uma tela inventar um novo.
function controlMarkers(source, file, markers = new Map()) {
  function visit(node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = controls.get(node.tagName.getText(tree))
      if (tag) {
        for (const prop of node.attributes.properties) {
          if (!ts.isJsxAttribute(prop) || !prop.name.text?.startsWith('data-')) continue
          const name = prop.name.text
          if (!markers.has(name)) markers.set(name, new Set())
          markers.get(name).add(tag)
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest)
  visit(tree)
  return markers
}

// Só o alvo da regra (ou seu ícone) importa. :has() e :not() descrevem condições.
function targetsControl({nodes}, markers, parent, outerTag) {
  const split = nodes.findLastIndex(node => node.type === 'combinator')
  const target = nodes.slice(split + 1)
  if (target.some(node => node.type === 'class' && node.value === 'icon')) {
    if (split > 0) return targetsControl({nodes: nodes.slice(0, split)}, markers, parent)
    if (parent && (split === 0 || !target.some(node => node.type === 'nesting'))) return true
  }
  const element = target.find(node => node.type === 'tag')?.value.toLowerCase()
  if (element && outerTag && element !== outerTag) return false
  const tag = element ?? outerTag
  return target.some(node =>
    (node.type === 'nesting' && parent) ||
    (node.type === 'class' && classes.has(node.value) && (!tag || tag === 'button')) ||
    (node.type === 'attribute' && (tag ? markers.get(node.attribute)?.has(tag) : markers.has(node.attribute))) ||
    (node.type === 'pseudo' && [':is', ':where'].includes(node.value) &&
      node.nodes.some(child => targetsControl(child, markers, parent, tag))))
}

function violations(css, markers, file) {
  const issues = []
  function visit(container, control = false, selector = '') {
    for (const node of container.nodes) {
      if (node.type === 'rule') {
        const list = selectors().astSync(node.selector)
        visit(node, list.nodes.some(child => targetsControl(child, markers, control)), node.selector)
      } else if (node.type === 'atrule' && node.nodes) {
        visit(node, control, selector)
      } else if (control && node.type === 'decl') {
        const fixedWidth = width.test(node.prop) && !['auto', '0', '100%'].includes(node.value)
        if (appearance.test(node.prop) || fixedWidth) {
          issues.push(`${file}:${node.source.start.line} — ${selector} redefine ${node.prop}`)
        }
      }
    }
  }
  visit(postcss.parse(css, {from: file}))
  return issues
}

test('A tela pode posicionar o controle, sem redefinir sua aparência', () => {
  const markers = controlMarkers('<IconButton data-extra icon="add" label="Novo"/>', 'example.tsx')
  const css = `
    .menu [data-extra] { position: absolute; right: 0; }
    .row:has(.icon-button), button:not([data-extra]) { background: transparent; }
    @media (hover: hover) { .menu :is([data-extra], .other):hover { background: red; } }
    .menu .icon-button > .icon { width: 20px; fill: currentColor; }
  `
  assert.deepEqual(violations(css, markers, 'example.css').map(line => line.split(' ').at(-1)), ['background', 'width', 'fill'])
})

test('Um marcador da tarefa só identifica controles de tipo compatível', () => {
  const markers = controlMarkers('<><IconButton data-pending/><Input data-pending/></>', 'example.tsx')
  const css = `
    div.user-message[data-pending] { background: red; }
    textarea:is([data-pending]) { background: red; }
    button[data-pending] { color: red; }
    input[data-pending] { padding: 2px; }
    [data-pending] { height: 20px; }
  `
  assert.deepEqual(violations(css, markers, 'example.css').map(line => line.split(' ').at(-1)), ['color', 'padding', 'height'])
})

test('CSS aninhado preserva o alvo em &:hover, ícones e regras condicionais', () => {
  const markers = new Map([['data-action', new Set(['button'])]])
  const css = `
    [data-action] {
      &:hover { background: red; }
      @media (forced-colors: active) { outline: none; }
      &:focus { & > .icon { width: 30px; } }
      & + .hint, & .label { color: red; }
      .row:has(&) { border: none; }
    }
  `
  assert.deepEqual(violations(css, markers, 'example.css').map(line => line.split(' ').at(-1)), ['background', 'outline', 'width'])
})

test('Estilos dos controles compartilhados ficam na base da biblioteca', () => {
  const markers = new Map([
    ['data-action', new Set(['button'])], ['data-size', new Set(['button'])],
    ['data-availability', new Set(['button'])], ['data-variant', new Set(['button', 'input', 'textarea'])],
    ['data-field', new Set(['input', 'textarea', 'select'])],
  ])
  for (const file of globSync('apps/ui/src/**/*.tsx')) {
    const source = readFileSync(file, 'utf8')
    if (!source.includes('data-')) continue
    controlMarkers(source, file, markers)
  }
  const issues = []
  for (const file of globSync('apps/ui/src/**/*.css')) {
    if (file.replaceAll('\\', '/') === 'apps/ui/src/styles/base.css') continue
    issues.push(...violations(readFileSync(file, 'utf8'), markers, file))
  }
  assert.deepEqual(issues, [], issues.join('\n'))
})
