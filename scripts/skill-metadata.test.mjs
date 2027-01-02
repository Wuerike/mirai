import assert from 'node:assert/strict'
import test from 'node:test'
import { skillMetadataErrors } from './skill-metadata.mjs'

const name = 'mirai-review'
const validate = fields => skillMetadataErrors(`---\nname: ${name}\n${fields}\n---\nCorpo`, name)

test('Valida o texto da descrição depois de interpretar o YAML', () => {
  for (const value of ['""', "''", '"  "', '# preencher depois', 'null', 'false', '[]', '|\n  ']) {
    assert.match(validate(`description: ${value}`)[0], /descrição/, value)
  }
  assert.match(validate('')[0], /descrição/)
  assert.deepEqual(validate('description: "Revisar #42" # comentário'), [])
})

test('Aceita nome entre aspas e descrição multilinha com CRLF', () => {
  const source = '---\r\nname: "mirai-review"\r\ndescription: >\r\n  Revisar\r\n  mudanças\r\n---'
  assert.deepEqual(skillMetadataErrors(source, name), [])
})

test('Rejeita YAML inválido, campos duplicados, pasta divergente e cabeçalho incompleto', () => {
  assert.match(validate('description: [')[0], /YAML inválido/)
  assert.match(validate('description: A\ndescription: B')[0], /YAML inválido/)
  assert.match(skillMetadataErrors('---\nname: outra\ndescription: A\n---', name)[0], /pasta/)
  assert.match(skillMetadataErrors('---\nname: mirai-review\ndescription: A\n---x', name)[0], /Cabeçalho/)
})

test('O corpo da skill não preenche um cabeçalho vazio', () => {
  const source = '---\n---\nname: mirai-review\ndescription: A\n---\n'
  assert.ok(skillMetadataErrors(source, name).length > 0)
})
