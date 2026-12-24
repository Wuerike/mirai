import assert from 'node:assert/strict'
import test from 'node:test'
import { count, discover, partition, verify } from './desktop-plan.mjs'

test('Distribuição cobre cada teste uma vez e mantém a medição com seus consumidores', async () => {
  const entries = await discover()
  const shards = partition(entries)
  assert.equal(shards.length, count)
  assert.deepEqual(shards.flatMap(group => group.names).sort(), entries.map(entry => entry.name).sort())
  const benchmarks = entries.filter(entry => entry.file === 'benchmarks')
  assert.ok(benchmarks.length >= 5)
  for (const {name} of benchmarks) assert.ok(shards[0].names.includes(name), name)
  assert.throws(() => partition([...entries, entries[0]]), /duplicado/)
  assert.throws(() => partition(entries.slice(0, count - 1)), /vazio/)
})

test('Consolidação recusa omissão, duplicação, troca e falha até em subteste', () => {
  const a = {name:'a', depth:0, ok:true}
  const b = {name:'b', depth:0, ok:true}
  const child = {name:'a', depth:1, ok:true}
  verify(['a','b'], [child,b,a])
  for (const result of [[a], [a,a], [a,b,b], [a,child], [a,{...b,name:'c'}], [a,b,{...child,ok:false}]]) {
    assert.throws(() => verify(['a','b'], result))
  }
})
