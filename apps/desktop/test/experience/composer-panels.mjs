import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { newTab, waitFor } from '../harness.mjs'
import { activityWithSessions, clickCenter, clickTabLabel, loadComposerFixture, packActivityPage, packCommand, readTabs, withStore } from './shared.mjs'

const fixturePanels='#composer-fixture .conversation-body'
const fixtureField=panel=>fixturePanels+':nth-child('+panel+') .composer-field textarea'
async function mountComposers(page,targets,path){
  await loadComposerFixture(page)
  await page.eval((targets,path)=>window.miraiComposerFixture.mount(targets,path),targets,path)
  await waitFor(page,(panels,count)=>document.querySelectorAll(panels+' textarea').length===count,fixturePanels,targets.length)
}

async function twoSessions(t){
  const {page}=await packActivityPage(t)
  await newTab(page,'Nova sessão')
  await waitFor(page,()=>document.querySelector('.workspace-tab [aria-selected=true]')?.textContent==='Sessão 2')
  const {path}=await packCommand(page,'files.list',page.scope)
  const targets=await withStore(page,store=>store.events(0).filter(event=>event.kind==='session.opened').map(event=>event.target))
  assert.equal(targets.length,2)
  await clickCenter(page,'.rail-settings')
  await waitFor(page,()=>document.querySelector('.settings-detail')&&!document.querySelector('.composer-field textarea'))
  return {page,path,targets}
}

const fixtureDrafts=page=>page.eval(panels=>[...document.querySelectorAll(panels+' textarea')].map(field=>field.value),fixturePanels)

test('PACK Dois compositores identificam os campos e preservam rascunhos distintos',async t=>{
  const {page,path,targets}=await twoSessions(t)
  await page.eval(target=>localStorage.setItem('mirai.draft.'+target.conversationId,'Rascunho anterior'),targets[0])
  await mountComposers(page,targets,path)
  const controls=await page.eval(panels=>[...document.querySelectorAll(panels+' textarea')].map(field=>({
    id:field.id,labels:[...field.labels].map(label=>[label.textContent,label.control===field]),
  })),fixturePanels)
  assert.equal(new Set(controls.map(control=>control.id)).size,2)
  assert.ok(controls.every(control=>control.id&&control.labels.length===1&&control.labels[0][1]))
  assert.deepEqual(await fixtureDrafts(page),['Rascunho anterior',''])
  await clickCenter(page,fixtureField(1))
  await page.chord('End')
  await page.type(' revisado')
  await clickCenter(page,fixtureField(2))
  await page.type('Outro rascunho')
  await page.eval((targets,path)=>window.miraiComposerFixture.mount(targets,path),targets,path)
  await waitFor(page,(panels,texts)=>[...document.querySelectorAll(panels+' textarea')].map(field=>field.value).join('|')===texts,fixturePanels,'Rascunho anterior revisado|Outro rascunho')
  assert.deepEqual(await fixtureDrafts(page),['Rascunho anterior revisado','Outro rascunho'])
})

test('PACK Menção, foco e envio atingem o compositor do painel que recebeu o gesto',async t=>{
  const {page,path,targets}=await twoSessions(t)
  await mkdir(join(path,'notas'))
  await writeFile(join(path,'notas','ensaio.txt'),'Notas para o envio de teste.\n')
  await mountComposers(page,targets,path)
  await clickCenter(page,fixtureField(1))
  await page.type('Leia ')
  await clickCenter(page,fixtureField(2))
  await page.type('Guarde este texto')
  const [x,y]=await page.eval(selector=>{
    const box=document.querySelector(selector).getBoundingClientRect()
    return [box.left+box.width/2,box.top+box.height/2]
  },fixturePanels+':first-child .history-scroll')
  await page.dropAt(x,y,[{mimeType:'application/x-mirai-paths',data:JSON.stringify({root:path,paths:['notas/ensaio.txt']})}])
  await waitFor(page,s=>document.activeElement.matches(s)&&document.activeElement.value==='Leia @ensaio.txt ',fixtureField(1))
  assert.deepEqual(await fixtureDrafts(page),['Leia @ensaio.txt ','Guarde este texto'])
  await page.key('Enter')
  await waitFor(page,s=>document.querySelector(s).value==='',fixtureField(1))
  await withStore(page,async store=>{
    const messages=()=>store.events(0).filter(event=>event.kind==='chat.message'&&event.payload.role==='user')
    for(let attempt=0;attempt<80&&!messages().length;attempt++)await new Promise(resolve=>setTimeout(resolve,25))
    assert.deepEqual(messages().map(event=>[event.target.sessionId,event.payload.text.trim()]),[[targets[0].sessionId,'Leia @notas/ensaio.txt']])
  })
  assert.deepEqual(await fixtureDrafts(page),['','Guarde este texto'])
})

test('O rascunho conserva imagens ao sair da sessão e depois de uma falha de envio',async t=>{
  const page=await activityWithSessions(t,2)
  await clickTabLabel(page,'Sessão 1')
  await page.eval(()=>{
    const data=new DataTransfer()
    data.items.add(new File([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aArsAAAAASUVORK5CYII='),c=>c.charCodeAt(0))],
      'imagem.png',{type:'image/png'}))
    const field=document.querySelector('.composer-field textarea')
    field.focus()
    field.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}))
  })
  const thumbnail='.chat-composer .attachment img[alt="imagem.png"]'
  await waitFor(page,selector=>document.querySelector(selector)?.src.startsWith('blob:'),thumbnail)
  const url=await page.eval(selector=>document.querySelector(selector).src,thumbnail)
  await clickTabLabel(page,'Sessão 2')
  assert.equal(await page.eval(selector=>!!document.querySelector(selector),thumbnail),false)
  await clickCenter(page,'.rail-settings')
  await waitFor(page,()=>!document.querySelector('.chat-composer'))
  await clickCenter(page,'.activity-rail button[aria-label="Atividades"]')
  await waitFor(page,()=>document.querySelector('.workspace-tabs'))
  await clickTabLabel(page,'Sessão 1')
  await waitFor(page,(selector,src)=>document.querySelector(selector)?.src===src,thumbnail,url)
  await page.sends({delay:450,fail:true})
  await page.eval(()=>document.querySelector('.composer-field textarea').focus())
  await page.type('Com imagem')
  await page.key('Enter')
  await waitFor(page,selector=>!document.querySelector(selector),thumbnail)
  await clickTabLabel(page,'Sessão 2')
  await new Promise(resolve=>setTimeout(resolve,500))
  await clickTabLabel(page,'Sessão 1')
  await waitFor(page,(selector,src)=>document.querySelector(selector)?.src===src &&
    document.querySelector('.composer-field textarea')?.value==='Com imagem',thumbnail,url)
  await page.eval(()=>document.querySelector('.composer-field textarea').focus())
  await page.key('Enter')
  await waitFor(page,selector=>!document.querySelector(selector) && document.querySelector('.user-message:not([data-pending]) .attachment'),thumbnail)
})

test('O menu de menções diferencia terminal e sessão com o mesmo nome',async t=>{
  const page=await activityWithSessions(t,2)
  const {tabs}=await readTabs(page)
  const target=tabs[1].target
  await packCommand(page,'session.rename',target,{title:'Revisão de dados'})
  const {id}=await packCommand(page,'terminal.create',page.scope)
  await packCommand(page,'terminal.rename',page.scope,{id,name:'Revisão de dados'})
  await clickTabLabel(page,'Sessão 1')
  await page.eval(()=>document.querySelector('.composer-field textarea').focus())
  async function choose(group){
    await page.type('@')
    const selector='.composer-menu .mention-group [role=option]'
    await waitFor(page,(selector,group)=>[...document.querySelectorAll(selector)].some(button=>
      button.closest('fieldset').querySelector('legend').textContent===group && button.querySelector('strong').textContent==='Revisão de dados'),selector,group)
    await page.chord('ArrowDown')
    await waitFor(page,()=>{
      const field=document.activeElement
      const list=document.getElementById(field.getAttribute('aria-controls'))
      const option=document.getElementById(field.getAttribute('aria-activedescendant'))
      return list?.matches('.composer-menu') && list.contains(option) && option?.matches('[role=option][aria-selected=true]')
    })
    await page.eval((selector,group)=>[...document.querySelectorAll(selector)].find(button=>
      button.closest('fieldset').querySelector('legend').textContent===group && button.querySelector('strong').textContent==='Revisão de dados').click(),selector,group)
  }
  await choose('Terminais')
  await choose('Sessões')
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value.replaceAll('\u2060','')),'@Revisão\u00a0de\u00a0dados @Revisão\u00a0de\u00a0dados\u00a0(2) ')
  await page.key('Enter')
  await t.waitFor(async()=>withStore(page,store=>{
    const text=store.events(0).findLast(event=>event.kind==='chat.message' && event.payload.role==='user')?.payload.text
    assert.ok(text?.includes(`@terminal[id=${id},`))
    assert.ok(text.includes(`@session[id=${target.sessionId},`))
  }))
})
