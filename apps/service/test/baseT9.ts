import test from 'node:test'
import assert from 'node:assert/strict'
import {approve,review} from '../../ui/src/chat/baseAdvice'
import {parseAdvice} from '../src/sessions/baseGuidance'
const marker=(n:number)=>'<<<<<<< HEAD\nlocal'+n+'\n=======\nremote\n>>>>>>> remote\n'
const text=marker(0)+marker(1)+marker(2)
const advice=parseAdvice(JSON.stringify({message:'analysis',proposals:[0,1,2].map(index=>({index,mine:'a',incoming:'b',reason:'compatibility',result:'merged'+index+'\n'}))}),3)
const proposals=review(text,advice)
test('BASE T9 C37 Revisão exibe mudanças de ambos os lados, justificativa e resultado antes de aplicar',async t=>{
 assert.deepEqual(proposals[1],{...advice.proposals[1],source:marker(1)})
 assert.equal(proposals[1].reason,'compatibility')
})
test('BASE T9 C39 Aprovação individual e em lote reflete apenas trechos válidos aprovados no editor',async t=>{
 const first=approve(text,proposals.slice(0,1))
 assert.equal(first.text,'merged0\n'+marker(1)+marker(2))
 const batch=approve(first.text.replace('local1','manual'),proposals.slice(1))
 assert.equal(batch.text,'merged0\n'+marker(1).replace('local1','manual')+'merged2\n')
 assert.equal(batch.stale,1)
})
test('BASE T9 C40 Proposta obsoleta exige revisão sem substituir edição manual',async t=>{
 const doubled=marker(0)+marker(0)
 const first=review(doubled,{...advice,proposals:[advice.proposals[0]]})
 const edited=doubled.replace("local0","manual")
 assert.deepEqual(approve(edited,first),{text:edited,stale:1})
 const changed=text.replace('local0','edit')
 assert.deepEqual(approve(changed,[proposals[0]]),{text:changed,stale:1})
})
test('BASE T9 C41 Alternância entre sessão e editor mantém decisões e pendências iguais',async t=>{
 const edited=approve(text,[proposals[1]]).text
 assert.deepEqual(review(edited,{...advice,proposals:advice.proposals.slice(0,2)}).map(p=>p.source),[marker(0),marker(2)])
 assert.ok(edited.includes('merged1'))
})
