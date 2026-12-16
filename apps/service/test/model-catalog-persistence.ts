import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test,{type TestContext} from 'node:test'
import {readModelCatalog,writeModelCatalog,type StoredModelCatalog} from '../src/providers/modelCatalogPersistence'

async function profile(t:TestContext) {
  const directory=await mkdtemp(join(tmpdir(),'mirai-model-catalog-'))
  t.after(()=>rm(directory,{recursive:true,force:true}))
  return directory
}

function entry(scope:string):StoredModelCatalog {
  return {scope,confirmedAt:1000,models:[{value:'small',displayName:'Small',description:'Rápido'}],
    efforts:[{model:'small',confirmedAt:1100,levels:['low','high'],defaultEffort:'low'}]}
}

test('CATSTORE-01 restaura catálogo e esforço com datas independentes',async t=>{
  const dir=await profile(t)
  const saved=entry('context-1')
  await writeModelCatalog(dir,[saved])
  assert.deepEqual(await readModelCatalog(dir),[saved])
  assert.equal(JSON.parse(await readFile(join(dir,'model-catalog.json'),'utf8')).version,1)
})

test('CATSTORE-02 descarta arquivo inválido e linhas corrompidas sem perder linhas válidas',async t=>{
  const dir=await profile(t)
  const path=join(dir,'model-catalog.json')
  const good=entry('context-1')
  await writeFile(path,'{"version":1')
  assert.deepEqual(await readModelCatalog(dir),[])
  await writeFile(path,JSON.stringify({version:2,entries:[good]}))
  assert.deepEqual(await readModelCatalog(dir),[])
  await writeFile(path,JSON.stringify({version:1,entries:[{...good,confirmedAt:-1},good]}))
  assert.deepEqual(await readModelCatalog(dir),[good])
})

test('CATSTORE-03 limita o cache aos contextos recentes e conserva o arquivo quando excede o limite de bytes',async t=>{
  const dir=await profile(t)
  const entries=Array.from({length:66},(_,index)=>entry(`context-${index}`))
  await writeModelCatalog(dir,entries)
  assert.deepEqual(await readModelCatalog(dir),entries.slice(2))
  await writeModelCatalog(dir,[{...entry('large'),models:[{value:'big',displayName:'Big',description:'x'.repeat(8*1024*1024)}]}])
  assert.deepEqual(await readModelCatalog(dir),entries.slice(2))
})
