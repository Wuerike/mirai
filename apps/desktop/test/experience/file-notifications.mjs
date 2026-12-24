import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { waitFor } from '../harness.mjs'
import { clickCenter, clickDraftEntry, draftTestPage, fileText, paneBody, paneSelections, replaceDraft, resizeView, splitByDrag, waitFileText, waitPaneSelections } from './shared.mjs'

test('PACK-054 Dois arquivos visíveis atualizam sem troca de foco',async t=>{
  const left='esquerda.txt',right='direita.txt'
  const {page,root}=await draftTestPage(t,{[left]:'Esquerda antes',[right]:'Direita antes'})
  await resizeView(page,1680,900)
  await clickDraftEntry(page,left)
  await waitFileText(page,'Esquerda antes')
  await clickDraftEntry(page,right)
  await waitFileText(page,'Direita antes')
  await splitByDrag(page)
  await waitPaneSelections(page,left,right)
  await clickCenter(page,'button[data-explorer-toggle][aria-expanded=true]')
  await waitFor(page,()=>document.querySelector('#workspace-explorer').hidden)
  const primary=paneBody('primary'),secondary=paneBody('secondary')
  await waitFileText(page,'Esquerda antes',primary)
  await waitFileText(page,'Direita antes',secondary)
  await clickCenter(page,primary+' '+fileText)
  await waitFor(page,selector=>document.activeElement.closest(selector)===document.querySelector(selector) &&
    document.querySelector(selector).dataset.focused==='true',primary)
  await page.fileRequests('start')
  const written=await Promise.all([
    writeFile(join(root,left),'Esquerda revisada').then(()=>performance.now()),
    replaceDraft(join(root,right),'Direita revisada'),
  ])
  await Promise.all([waitFileText(page,'Esquerda revisada',primary),waitFileText(page,'Direita revisada',secondary)])
  const elapsed=performance.now()-Math.min(...written)
  assert.ok(elapsed<=2_000,'Os dois painéis mudaram após '+Math.round(elapsed)+' ms')
  assert.deepEqual(await paneSelections(page),[left,right])
  assert.equal(await page.eval(selector=>document.activeElement.closest(selector)?.dataset.focused,primary),'true')
  assert.ok((await page.fileRequests()).some(r=>r.action==='files.watch' && r.payload.dirs.length===0 &&
    r.payload.files.includes(left) && r.payload.files.includes(right)))

  await page.fileRequests('start')
  await replaceDraft(join(root,left),'Somente à esquerda')
  await waitFileText(page,'Somente à esquerda',primary)
  assert.deepEqual((await page.fileRequests()).filter(r=>r.action==='draft.read').map(r=>r.payload.path),[left])
  assert.equal(await page.eval(selector=>document.querySelector(selector).textContent.replace(/\s/g,' '),secondary+' '+fileText),'Direita revisada')
  t.diagnostic('Duas colunas com explorador fechado atualizadas em '+Math.round(elapsed)+' ms')
})
