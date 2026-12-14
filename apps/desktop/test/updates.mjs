import assert from 'node:assert/strict'
import test from 'node:test'
import { releaseStatus } from '../src/updates/release.ts'

const stable = { tag_name:'v0.10.0', draft:false, prerelease:false }

test('CHECK-06 0.10.0 supera 0.9.0 e versões iguais ou anteriores não geram oferta', () => {
  assert.equal(releaseStatus(stable, '0.9.0'), 'newer')
  for (const installed of ['0.10.0', '0.10.1', '0.11.0', '1.0.0']) {
    assert.equal(releaseStatus(stable, installed), 'current')
  }
  assert.equal(releaseStatus({ ...stable, tag_name:'v10.0.0' }, '9.99.99'), 'newer')
  assert.equal(releaseStatus({ ...stable, tag_name:'v0.9.11' }, '0.9.9'), 'newer')
  assert.equal(releaseStatus({ ...stable, tag_name:'v0.9.9007199254740991' }, '0.9.9007199254740990'), 'newer')
})

test('CHECK-07 rascunho, prévia, sufixo e zero inicial são recusados', () => {
  for (const flag of ['draft', 'prerelease']) {
    for (const value of [true, 'false', undefined]) {
      assert.equal(releaseStatus({ ...stable, [flag]:value }, '0.9.0'), 'unavailable')
    }
  }
  for (const tag_name of ['0.10.0', 'v1.2', 'v1.2.0.0', 'v01.2.0', 'v1.02.0', 'v1.2.00',
    'v1.2.0-rc1', 'v1.2.0+build', 'v1.-2.0', 'v1.2.0\n', 'v1.2.9007199254740992', 'v9007199254740993.1.0', null]) {
    assert.equal(releaseStatus({ ...stable, tag_name }, '0.9.0'), 'unavailable', tag_name)
  }
  assert.equal(releaseStatus(stable, '0.9.9007199254740992'), 'unavailable')
})
