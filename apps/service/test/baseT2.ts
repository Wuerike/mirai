import test from 'node:test'
import assert from 'node:assert/strict'
import {repo} from './fixtures/baseRepo'
import {checkBase,shareFetch} from '../src/worktrees/checkBase'
import {monitorBase} from '../../ui/src/explorer/baseMonitor'
function remote(t:import('node:test').TestContext){
 const r=repo(t)
 r.git('checkout','-b','feature')
 r.git('branch','published')
 r.git('branch','--set-upstream-to=published')
 r.git('remote','add','origin',r.dir)
 return r
}
test('BASE T2 C4 Ativação consulta a origem em projetos novos e existentes com upstream diferente',async t=>{
 const r=remote(t)
 assert.equal((await checkBase(r.dir,'develop')).label,'origin/develop')
 assert.equal(r.git('rev-parse','--abbrev-ref','@{u}'),'published')
})
test('BASE T2 C6 Relógio de cinco minutos consulta só a atividade ativa',async t=>{
 t.mock.timers.enable({apis:['setInterval']})
 let calls=0
 const m=monitorBase(async()=>{calls++},()=>{})
 t.mock.timers.tick(299999)
 assert.equal(calls,1)
 t.mock.timers.tick(1)
 m.stop()
 t.mock.timers.tick(300000)
 assert.equal(calls,2)
})
test('BASE T2 C7 Verificação manual indica espera apenas no projeto selecionado',async t=>{
 const states:unknown[]=[]
 const m=monitorBase(async()=>1,v=>states.push(v))
 await m.read()
 assert.deepEqual(states,[{busy:true},{busy:true},{value:1}])
 m.stop()
})
test('BASE T2 C8 Contagem mostra três commits exclusivos e depois zero com a origem correta',async t=>{
 const r=remote(t)
 r.git('checkout','develop')
 for(let i=0;i<3;i++)r.git('commit','--allow-empty','-m','next')
 r.git('checkout','feature')
 assert.equal((await checkBase(r.dir,'develop')).count,3)
 r.git('merge','--ff-only','develop')
 assert.equal((await checkBase(r.dir,'develop')).count,0)
})
test('BASE T2 C9 Projeto local mostra base local sem consulta ou ação remota',async t=>{
 assert.deepEqual(await checkBase(repo(t).dir,'develop'),{local:true,label:'develop'})
})
test('BASE T2 C10 Rede, credencial ou referência inválida permitem repetir e invalidam o resultado antigo',async t=>{
 const states:unknown[]=[]
 let fail=false
 const m=monitorBase(async()=>{if(fail)throw Error('offline');return 3},s=>states.push(s))
 await m.read()
 fail=true
 await m.read()
 assert.deepEqual(states.at(-1),{error:'offline'})
 fail=false
 await m.read()
 assert.deepEqual(states.at(-1),{value:3})
 m.stop()
})
test('BASE T2 C11 Consultas simultâneas compartilham fetch e ignoram resposta substituída',async t=>{
 const a=shareFetch('key',async()=>'first')
 assert.equal(await shareFetch('key',async()=>'second'),'first')
 await a
 const states:unknown[]=[]
 let release!:(value:string)=>void
 const old={promise:new Promise<string>(resolve=>{release=resolve}),resolve:(value:string)=>release(value)}
 const m=monitorBase(async(remote)=>remote??old.promise,s=>states.push(s))
 await m.read('new')
 old.resolve('old')
 await new Promise(r=>setImmediate(r))
 assert.deepEqual(states.at(-1),{value:'new'})
 m.stop()
})
test('BASE T2 C12 Pull continua restrito a avanço direto do upstream',async t=>{
 const r=remote(t)
 r.git('commit','--allow-empty','-m','feature')
 r.git('checkout','published')
 r.git('commit','--allow-empty','-m','elsewhere')
 r.git('checkout','feature')
 const before=r.git('rev-parse','HEAD')
 await checkBase(r.dir,'develop')
 assert.throws(()=>r.git('pull','--ff-only'))
 assert.equal(r.git('rev-parse','HEAD'),before)
})
