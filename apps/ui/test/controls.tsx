import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Button, Disclosure, IconButton } from '../src/ui/Button'
import { Check, Input, Select, Textarea } from '../src/ui/Input'
import { MenuItem, MenuOption } from '../src/ui/Menu'

test('o spread preserva o identificador sem repassar altura ou classe da tela', () => {
  const styled = { id: 'save', style: { height: 150 } }
  const named = { id: 'name', className: 'custom' }
  // @ts-expect-error A altura pertence ao controle.
  const button = <Button {...styled}>Salvar</Button>
  // @ts-expect-error A classe pertence ao campo.
  const input = <Input {...named}/>
  const html = renderToStaticMarkup(<>{button}{input}</>)
  assert.match(html, /id="save"/)
  assert.match(html, /id="name"/)
  assert.doesNotMatch(html, /style=|custom/)
})

// O tsc de npm run check falha se uma dessas combinações passar a ser aceita.
export function invalidCombinations() {
  // @ts-expect-error A variante precisa existir na biblioteca.
  const variant = <Button variant="settings">Salvar</Button>
  // @ts-expect-error O botão de ícone exige nome acessível.
  const icon = <IconButton icon="close"/>
  // @ts-expect-error Um resumo representa um turno ou uma ferramenta.
  const summary = <Disclosure turn tool expanded onToggle={() => {}}>Item</Disclosure>
  // @ts-expect-error Um grupo de opções exige nome.
  const radio = <Check type="radio"/>
  // @ts-expect-error O indicador de pendências precisa anunciar a expansão.
  const alert = <IconButton variant="alert" label="Avisos"/>
  // @ts-expect-error A superfície é definida pelo grupo.
  const highlighted = <IconButton icon="search" data-action-surface="highlight" label="Busca"/>
  // @ts-expect-error A estrela é fornecida pela variante e precisa indicar o estado.
  const favorite = <IconButton variant="favorite" label="Favorito"/>
  // @ts-expect-error A disponibilidade é uma indicação do filtro.
  const unavailable = <Button variant="primary" availability="unavailable">Salvar</Button>
  // @ts-expect-error Um filtro precisa indicar se está ativo.
  const filter = <Button variant="filter">Todos</Button>
  // @ts-expect-error O campo compacto de uma linha representa uma busca.
  const search = <Input variant="compact" type="number" aria-label="Número"/>
  // @ts-expect-error A captura de atalhos não permite edição nativa.
  const shortcut = <Input variant="shortcut" aria-label="Atalho"/>
  return {variant, icon, summary, radio, alert, highlighted, favorite, unavailable, filter, search, shortcut}
}

test('os controles filtram estilos em execução e preservam atributos da tarefa', () => {
  // Uma origem externa pode trazer propriedades ausentes no tipo declarado.
  const external = {
    className: 'custom', style: { height: 150 }, 'data-density': 'custom', 'data-action-surface': 'custom',
    'data-size': 'custom', 'data-variant': 'custom', 'data-action': 'custom',
    'data-field': 'custom', 'data-availability': 'custom', 'data-task': 'find', 'aria-label': 'Busca',
  }
  const props: {'aria-label': string} = external
  const controls = {
    button: <Button {...props} variant="primary" size="sm">Salvar</Button>,
    iconButton: <IconButton {...props} icon="search" label="Busca"/>,
    input: <Input {...props}/>, textarea: <Textarea {...props}/>, check: <Check {...props}/>,
    select: <Select {...props}><option>Item</option></Select>,
    menuItem: <MenuItem {...props}>Item</MenuItem>, menuOption: <MenuOption {...props} selected>Item</MenuOption>,
  }
  for (const control of Object.values(controls)) {
    const html = renderToStaticMarkup(control)
    assert.doesNotMatch(html, /custom|style=/)
    assert.match(html, /data-task="find"/)
    assert.match(html, /aria-label="Busca"/)
  }
  const button = renderToStaticMarkup(controls.button)
  assert.match(button, /class="primary"/)
  assert.match(button, /data-size="sm"/)
})
