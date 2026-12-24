import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { desktop, newTab, waitFor } from '../harness.mjs'
import { applyPicker, choosePickerFilter, continueWithoutAgent, message, openAgentSettings, openRealPicker, packCommand, pick, pickerConversation, pickerNames, realPickerTrigger, resizeView, selectDefaultAgent, selectRealModel, selectedEffort, showComposer, transport, triggerText, waitComposerAgents } from './shared.mjs'

test('AGENT-01 seleção inicial exibe o padrão e permite trocar antes do primeiro envio',async t=>{
  const page=await pickerConversation(t)
  assert.match(await triggerText(page),/Claude Code/)
  for(const width of [1680,1280]){
    await resizeView(page,width,840)
    await waitFor(page,(sel,wide)=>{
      const button=document.querySelector(sel)
      return button.querySelector('.picker-agent-mark')?.getBoundingClientRect().width>0 &&
        button.querySelector('b')?.getBoundingClientRect().width>0 &&
        button.innerText.includes('Claude Code')===wide && button.getAttribute('aria-label').includes('Claude Code')
    },realPickerTrigger,width===1680)
  }
  for(const [index,[name,model]] of [['codex','gpt'],['opencode','modelo-opencode'],['copilot','modelo-copilot'],['claude','opus']].entries()){
    if(index>0){
      await newTab(page,'Nova sessão')
      await waitFor(page,title=>document.querySelector('.workspace-tab[data-selected=true]')?.textContent.includes(title),`Sessão ${index+1}`)
    }
    await waitFor(page,()=>document.querySelector('.picker-trigger:not(:disabled)'))
    await openRealPicker(page)
    await selectRealModel(page,name,model)
    await applyPicker(page)
    await waitFor(page,name=>document.querySelector('.picker-trigger .picker-agent-mark')?.dataset.provider===name&&
      !document.querySelector('.model-catalog-menu:popover-open'),name)
    await message(page,'AUTOR '+name)
    await waitFor(page,name=>document.querySelector('.assistant-author')?.dataset.provider===name,name)
    assert.ok(await page.eval(name=>document.querySelector('.conversation-body').textContent.includes('Resposta de '+name),name))
  }
  await openAgentSettings(page)
  await selectDefaultAgent(page,'opencode')
  await page.reload()
  await waitFor(page,()=>document.querySelector('button[aria-label^="Atividades"]'))
  await page.eval(()=>document.querySelector('button[aria-label^="Atividades"]').click())
  await waitFor(page,()=>document.querySelector('button[aria-label="Nova aba"]'))
  await newTab(page,'Nova sessão')
  await waitFor(page,()=>document.querySelector('.picker-trigger .picker-agent-mark')?.dataset.provider==='opencode')
})

test('Composer mostra o modelo efetivo do Codex antes de abrir o seletor ou enviar',async t=>{
  const page=await pickerConversation(t)
  await openAgentSettings(page)
  await selectDefaultAgent(page,'codex')
  await showComposer(page)
  await newTab(page,'Nova sessão')
  await waitFor(page,()=>document.querySelector('.picker-trigger b')?.textContent==='GPT-5.4 mini')
  assert.match(await triggerText(page),/Codex\s*·\s*GPT-5\.4 mini\s*·\s*Médio/)
  assert.equal((await transport(page)).some(row=>row.agent==='codex'&&row.action==='send'),false)
  await openRealPicker(page)
  await waitFor(page,()=>document.querySelector('.picker-model-row[data-provider=codex][data-model=mini][data-selected=true]'))
  await t.waitFor(async()=>assert.equal(await selectedEffort(page),'medium'))
  await page.key('Escape')
  await message(page,'AUTOR com modelo automático')
  await waitFor(page,()=>document.querySelector('.assistant-author[data-provider=codex]'))
  const sent=(await transport(page)).find(row=>row.text==='AUTOR com modelo automático')
  assert.deepEqual([sent.agent,sent.model,sent.effort],['codex',undefined,undefined])
})

test('PICKER-C22 Autenticação pendente fica visível e mantém o rascunho',async t=>{
  const page=await desktop(t,'setup')
  await continueWithoutAgent(page)
  await writeFile(join(page.dir,'agent-present-claude'),'externo')
  await writeFile(join(page.dir,'agent-present-copilot'),'externo')
  await writeFile(join(page.dir,'agent-present-codex'),'externo')
  await writeFile(join(page.dir,'agent-status-copilot'),'login')
  await writeFile(join(page.dir,'agent-status-codex'),'failed')
  await packCommand(page,'providers.detect',page.scope)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await pick(page,'.composer-field textarea')
  await page.type('texto para tentar novamente')
  await waitComposerAgents(page,['claude','copilot'])
  await openRealPicker(page)
  await choosePickerFilter(page,'copilot')
  await waitFor(page,()=>document.querySelector('.picker-note')?.textContent.includes('Autenticação pendente'))
  assert.deepEqual(await pickerNames(page),[])
  await page.key('Escape')
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),'texto para tentar novamente')
})
