import test from 'node:test'
import assert from 'node:assert/strict'
import {repo} from './fixtures/baseRepo'
import {resolveBase} from '../src/worktrees/resolveBase'
test('BASE T1 C1 Preparação local usa o commit escolhido sem rede ou confirmação',async t=>{
 const r=repo(t)
 r.git('branch','origin/local')
 assert.deepEqual(await resolveBase(r.dir,'origin/local','one'),{commit:r.head})
})
test('BASE T1 C2 Falha remota com base local oferece repetir ou usar o commit exibido',async t=>{
 const r=repo(t)
 r.git('remote','add','origin',r.dir+'/missing')
 assert.equal((await resolveBase(r.dir,'develop','two')).localCommit,r.head)
})
test('BASE T1 C3 Referência ausente não cria checkout de outra base',async t=>{
 const r=repo(t)
 await assert.rejects(resolveBase(r.dir,'missing','three'),/missing/)
})
test('BASE T1 C5 Dois remotos ambíguos exigem escolha antes da busca e preservam a seleção válida',async t=>{
 const r=repo(t)
 for(const name of ['a','b'])r.git('remote','add',name,r.dir)
 assert.deepEqual((await resolveBase(r.dir,'develop','four')).choices,['a','b'])
 const qualified='refs/remotes/b/develop'
 assert.equal((await resolveBase(r.dir,qualified,'five')).commit,r.head)
 assert.equal((await resolveBase(r.dir,qualified,'six')).commit,r.head)
})
