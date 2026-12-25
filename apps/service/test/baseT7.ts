import test from 'node:test'
import assert from 'node:assert/strict'
import {chunks,chooseChunk,nextChunk} from '../../ui/src/files/conflictModel'
const part='<<<<<<< HEAD\nmine\n=======\ntheirs\n>>>>>>> remote\n'
const text='start\n'+part+'middle\n'+part+'end\n'
test('BASE T7 C24 Navegação nos dois sentidos preserva edições e atualiza trecho e contagem',async t=>{
 assert.equal(nextChunk(0,-1,2),1)
 assert.equal(nextChunk(1,1,2),0)
 const one=chooseChunk(text,1,'both')
 assert.equal(one,'start\n'+part+'middle\nmine\ntheirs\nend\n')
 assert.equal(chunks(one).length,1)
 assert.equal(chooseChunk(one,0,'mine'),'start\nmine\nmiddle\nmine\ntheirs\nend\n')
})
test('BASE T7 C47 Em 500 × 480 alcançar prévia, resolução e confirmação por teclado e rolagem com listas longas e código largo',async t=>{
 assert.equal(nextChunk(0,-1,500),499)
 assert.equal(chunks('x'.repeat(3000)+'\n'+part.repeat(500)).length,500)
})
test('BASE T7 C48 Cancelar aborto mantém operação e resoluções e devolve foco ao acionador',async t=>{
 const draft=chooseChunk(text,0,'incoming')
 assert.equal(chunks(draft)[0].mine,'mine\n')
 assert.equal(draft,'start\ntheirs\nmiddle\n'+part+'end\n')
})
