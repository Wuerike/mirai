import { git } from '../git-explorer.mjs'
import assert from 'node:assert/strict'
import { mkdir, readFile, rm as removeFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { desktop, newTab, waitFor } from '../harness.mjs'
import { agentAttempts, agentDialog, choosePickerFilter, clickAgentButton, clickAgentControl, continueWithoutAgent, defaultAgent, detectAgents, evidence, expectUsageAgents, fixtureActivityButton, openAgentSettings, openFixtureActivity, openRealPicker, openRealReview, openUsage, packCommand, pendingReviewMode, pick, pickerNames, rescanAgents, row, settingsAgentList, settingsAgentRow, showComposer, themeClick, triggerText, usageClientState, usagePage, usageState, waitAgentText, waitComposerAgents } from './shared.mjs'

test('PACK-065 Sem agente preserva operações locais',async t=>{
  const page=await desktop(t,'setup-history')
  await page.resize([1280,840])
  await continueWithoutAgent(page)
  await waitFor(page,()=>document.querySelector('.user-bubble')?.textContent==='Histórico guardado antes da remoção')
  const project=join(page.dir,'projeto-local')
  await mkdir(project)
  git(project,'init','-q','-b','main')
  git(project,'commit','--allow-empty','-qm','base')
  await page.folders([project])
  await clickAgentControl(page,'.activity-rail button[aria-label="Projetos"]')
  await waitFor(page,()=>document.querySelector('.clone-form [data-folder-trigger]'))
  await clickAgentControl(page,'.clone-form [data-folder-trigger]')
  await waitFor(page,()=>document.querySelector('.clone-entry .choice-trigger')?.value==='main')
  await clickAgentControl(page,'.clone-form [type=submit]')
  await waitFor(page,()=>document.querySelector('.sidebar-panel .nav-entry-name')?.textContent==='projeto-local')
  await clickAgentControl(page,'.activity-rail button[aria-label="Atividades"]')
  await waitFor(page,()=>document.querySelector('button[aria-label="Nova atividade"]'))
  await clickAgentControl(page,'button[aria-label="Nova atividade"]')
  await waitFor(page,()=>document.querySelector('.form .path-preview'))
  await clickAgentControl(page,'.form input[required]')
  await page.type('Atividade sem agente')
  await waitFor(page,()=>document.querySelector('.form [type=submit]')?.disabled===false)
  await clickAgentControl(page,'.form [type=submit]')
  await waitFor(page,()=>document.querySelector('.nav-activity-link[aria-current=page] .nav-activity-title')?.textContent==='Atividade sem agente')
  await waitFor(page,()=>document.querySelector('button[aria-label="Nova aba"]'))
  await newTab(page,'Novo arquivo')
  await waitFor(page,()=>document.querySelector('.file-view .monaco-editor'))
  await clickAgentControl(page,'.file-view .view-lines')
  await page.type('Arquivo criado sem agente')
  await waitFor(page,()=>document.querySelector('.file-view [role=status]')?.textContent==='Não salvo')
  await page.chord('Mod+s')
  await waitFor(page,()=>document.querySelector('.file-view [role=status]')?.textContent==='')
  await clickAgentControl(page,'.rail-settings')
  await waitFor(page,()=>document.querySelector('.settings-detail h1')?.textContent==='Sessões')
  await page.restart()
  await waitFor(page,()=>document.querySelector('.file-view .view-lines')?.textContent.replace(/\s/g,' ').includes('Arquivo criado sem agente'))
  await page.eval(()=>[...document.querySelectorAll('.nav-activity-link')].find(button=>button.querySelector('.nav-activity-title')?.textContent==='Desktop test').click())
  await waitFor(page,()=>document.querySelector('.user-bubble')?.textContent==='Histórico guardado antes da remoção')
  assert.equal(await page.eval(dialog=>!!document.querySelector(dialog),agentDialog),false)
  assert.deepEqual(await agentAttempts(page),[])
})

test('PACK-066 Execução indisponível preserva o texto',async t=>{
  const page=await desktop(t,'setup')
  await continueWithoutAgent(page)
  const draft='Delegue esta revisão depois'
  await clickAgentControl(page,'.composer-field textarea')
  await page.type(draft)
  assert.equal(await page.eval(()=>document.querySelector('.composer-send').disabled),true)
  await page.key('Enter')
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),draft)
  const {tabs}=await packCommand(page,'tabs.read',page.scope)
  await page.restart()
  await waitFor(page,draft=>document.querySelector('.composer-field textarea')?.value===draft,draft)
  assert.equal(await page.eval(()=>document.querySelectorAll('.user-bubble, .nav-session[title="Sem agente"]').length),0)
  assert.deepEqual(await agentAttempts(page),[])
})
const agentOptions=page=>page.eval(selector=>[...document.querySelectorAll(selector+' input:not(:disabled)')].map(input=>[input.value,input.getAttribute('aria-label')]),settingsAgentList)
const disabledAgentOptions=page=>page.eval(selector=>[...document.querySelectorAll(selector+' input:disabled')].map(input=>[input.value,input.closest('li').dataset.agentStatus]),settingsAgentList)
const waitSettingsAgent=(page,provider,status)=>waitFor(page,(s,p,status)=>document.querySelector(s+` [data-agent-provider="${p}"]`)?.dataset.agentStatus===status,settingsAgentList,provider,status)

test('PACK-067 Configuração oferece seleção e instalação na mesma lista',async t=>{
  const page=await desktop(t,'setup')
  await continueWithoutAgent(page)
  await openAgentSettings(page)
  for(const size of [[1280,840],[700,480]]){
    await page.resize(size)
    await waitFor(page,([width,height])=>innerWidth===width&&innerHeight===height,size)
    const rows=await page.eval(s=>[...document.querySelectorAll(s+' label.agent-selection-choice')].map(label=>{
      const radio=label.querySelector('input').getBoundingClientRect(),name=label.querySelector('strong').getBoundingClientRect()
      return {width:radio.width,height:radio.height,left:radio.left,inline:radio.right<name.left&&radio.top<name.bottom&&name.top<radio.bottom}
    }),settingsAgentList)
    assert.equal(rows.length,5)
    assert.ok(rows.every(row=>row.width===16&&row.height===16&&row.left===rows[0].left&&row.inline),JSON.stringify(rows))
  }
  assert.deepEqual(await agentOptions(page),[])
  assert.equal(await page.eval(selector=>document.querySelector(selector).disabled,defaultAgent),true)
  assert.equal(await page.eval(s=>document.querySelectorAll(s+' input:checked').length,settingsAgentList),1)
  await waitFor(page,s=>document.querySelector(s+' [data-install-agent="codex"]:not(:disabled)'),settingsAgentList)
  await clickAgentControl(page,settingsAgentList+' [data-install-agent="codex"]')
  await waitAgentText(page,'Instalar Codex neste ambiente?')
  await clickAgentButton(page,'Cancelar')
  await waitFor(page,dialog=>!document.querySelector(dialog),agentDialog)
  assert.ok(await page.eval(s=>!!document.querySelector(s),settingsAgentList))
  assert.deepEqual(await agentAttempts(page),[])
  assert.deepEqual(await agentOptions(page),[])
})

test('PACK Preferência de agente reaparece com o cliente e mantém login pendente visível',async t=>{
  const page=await desktop(t,'setup')
  await continueWithoutAgent(page)
  await openAgentSettings(page)
  await writeFile(join(page.dir,'agent-present-codex'),'externo')
  await writeFile(join(page.dir,'agent-status-opencode'),'login')
  await writeFile(join(page.dir,'agent-status-copilot'),'incompatible')
  await rescanAgents(page)
  assert.deepEqual(await agentOptions(page),[['codex','Codex']])
  assert.ok(await page.eval(s=>document.querySelector(s+' [data-agent-provider=opencode] button')?.textContent==='Entrar em OpenCode',settingsAgentList))
  await page.eval(s=>document.querySelector(s+' input[value=codex]').focus(),settingsAgentList)
  await page.chord('Space')
  await waitFor(page,selector=>document.querySelector(selector)?.value==='codex',defaultAgent)
  await removeFile(join(page.dir,'agent-present-codex'))
  await rescanAgents(page)
  assert.deepEqual(await agentOptions(page),[])
  assert.equal(await page.eval(selector=>document.querySelector(selector).value,defaultAgent),'codex')
  await page.restart()
  await openAgentSettings(page)
  await waitSettingsAgent(page,'opencode','login')
  assert.equal(await page.eval(selector=>document.querySelector(selector).value,defaultAgent),'codex')
  await writeFile(join(page.dir,'agent-present-codex'),'externo')
  await rescanAgents(page)
  assert.equal(await page.eval(selector=>document.querySelector(selector).value,defaultAgent),'codex')
  assert.deepEqual(await agentAttempts(page),[])
})

async function composerAgentOptions(page){
  await openRealPicker(page)
  const options=await page.eval(()=>[...document.querySelectorAll('.picker-wide-agents [data-filter]')]
    .map(button=>[button.dataset.filter,button.title]))
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('.model-catalog-menu:popover-open'))
  return options
}

test('PACK Compositor guarda a revisão quando o destino desaparece',async t=>{
  const page=await desktop(t,'setup',{secondaryAgents:'controlled'})
  await page.resize([1280,840])
  await continueWithoutAgent(page)
  for(const provider of ['claude','codex'])await writeFile(join(page.dir,'agent-present-'+provider),'externo')
  await packCommand(page,'providers.detect',page.scope)
  const {tabs:[{target}]}=await packCommand(page,'tabs.read',page.scope)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await pick(page,'.composer-field textarea')
  await page.type('AUTOR conversa de origem')
  await waitFor(page,()=>!document.querySelector('.composer-send')?.disabled)
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.assistant-author'))
  await openRealReview(page,'codex','fixture/codex')
  await pick(page,'.picker-review input[value=history]')
  await removeFile(join(page.dir,'agent-present-codex'))
  await packCommand(page,'providers.detect',page.scope)
  await waitFor(page,()=>document.querySelector('.picker-review .primary')?.disabled===true)
  assert.equal(await pendingReviewMode(page),'history')
  assert.deepEqual((await packCommand(page,'tabs.read',page.scope)).tabs[0].target,target)
  await writeFile(join(page.dir,'agent-present-codex'),'externo')
  await packCommand(page,'providers.detect',page.scope)
  await waitFor(page,()=>document.querySelector('.picker-review .primary')?.disabled===false)
  assert.equal(await pendingReviewMode(page),'history')
  await packCommand(page,'navigation.select',page.secondary.scope)
  await waitFor(page,()=>!document.querySelector('.picker-review')&&
    document.querySelector('.nav-activity-link[aria-current=page] .nav-activity-title')?.textContent==='Outro ambiente')
  await openFixtureActivity(page,'Desktop test')
  assert.match(await triggerText(page),/Claude Code/)
  assert.equal(await page.eval(()=>!!document.querySelector('.picker-review')),false)
})

test('PACK Compositor vazio mantém a sessão e o rascunho no ambiente de origem',async t=>{
  const page=await desktop(t,'setup',{secondaryAgents:'setup'})
  await page.resize([1280,840])
  await continueWithoutAgent(page)
  const first=await page.eval(selector=>document.querySelector(selector+'[aria-current=page] .nav-activity-title').textContent,fixtureActivityButton)
  const second=first==='Desktop test'?'Outro ambiente':'Desktop test'
  const source=first==='Desktop test'?page:page.secondary
  await writeFile(join(source.dir,'agent-present-claude'),'externo')
  await packCommand(page,'providers.detect',source.scope)
  await waitComposerAgents(page,['claude'])
  assert.equal(await page.eval(()=>document.querySelector('.picker-trigger').disabled),false)
  const {tabs:[{target}]}=await packCommand(page,'tabs.read',source.scope)
  const draft='Rascunho do ambiente de origem'
  await clickAgentControl(page,'.composer-field textarea')
  await page.type(draft)
  await openFixtureActivity(page,second)
  await continueWithoutAgent(page)
  await waitComposerAgents(page,[])
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),'')
  await openFixtureActivity(page,first)
  await waitComposerAgents(page,['claude'])
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),draft)
  await openRealPicker(page)
  await choosePickerFilter(page,'claude')
  await removeFile(join(source.dir,'agent-present-claude'))
  await packCommand(page,'providers.detect',source.scope)
  await waitFor(page,()=>document.querySelector('.model-catalog-menu:popover-open')&&
    !document.querySelector('.picker-wide-agents [data-filter], .picker-narrow-agents')&&
    document.querySelector('.picker-common-filters [data-filter=all]')?.getAttribute('aria-pressed')==='true')
  await waitFor(page,()=>document.querySelector('.chat-note')?.textContent==='Claude Code está indisponível neste ambiente.')
  assert.deepEqual(await pickerNames(page),[])
  assert.equal(await page.eval(()=>document.querySelector('.picker-footer .primary').disabled),true)
  await page.key('Escape')
  assert.match(await triggerText(page),/Claude Code/)
  assert.equal(await page.eval(()=>document.querySelector('.composer-field textarea').value),draft)
  assert.deepEqual((await packCommand(page,'tabs.read',source.scope)).tabs[0].target,target)
})

async function usageRequests(page){
  const text=await readFile(join(page.dir,'usage-requests.jsonl'),'utf8').catch(error=>{
    if(error.code==='ENOENT')return ''
    throw error
  })
  return text.trim().split('\n').filter(Boolean).map(line=>JSON.parse(line))
}

test('PACK-059 Verificação pendente é distinta de ausência',async t=>{
  const page=await desktop(t,'setup')
  await continueWithoutAgent(page)
  await openAgentSettings(page)
  await waitFor(page,s=>document.querySelector(s)?.textContent.includes('Nenhum cliente de agente encontrado'),settingsAgentRow)
  const pause=join(page.dir,'agent-detect-pause')
  await writeFile(pause,'pause')
  try{
    await themeClick(page,detectAgents)
    await waitFor(page,s=>document.querySelector(s)?.textContent.includes('Verificando clientes de agentes…'),settingsAgentRow)
    await t.waitFor(async()=>{
      const {inventory}=await packCommand(page,'providers.status',page.scope)
      assert.equal(inventory.status,'checking')
      assert.deepEqual(inventory.clients,[])
    })
    assert.ok(await page.eval(dialog=>{
      const form=document.querySelector(dialog)
      return !form.textContent.includes('Nenhum cliente de agente encontrado')&&
        [...form.querySelectorAll('[data-install-agent]')].every(button=>button.disabled)
    },settingsAgentRow))
  }finally{await removeFile(pause,{force:true})}
  await waitFor(page,s=>document.querySelector(s)?.textContent.includes('Nenhum cliente de agente encontrado'),settingsAgentRow)
  const {inventory}=await packCommand(page,'providers.status',page.scope)
  assert.equal(inventory.status,'checked')
  assert.deepEqual(inventory.clients.map(client=>client.status),Array(5).fill('missing'))
  assert.deepEqual(await agentOptions(page),[])
  assert.deepEqual(await agentAttempts(page),[])
})

test('PACK-060 Falha permite nova tentativa sem vazar ambiente',async t=>{
  const page=await desktop(t,'setup',{secondaryAgents:'setup'})
  await page.resize([1280,840])
  await continueWithoutAgent(page)
  await openFixtureActivity(page,'Desktop test')
  await writeFile(join(page.dir,'agent-present-claude'),'externo')
  await openAgentSettings(page)
  await rescanAgents(page)
  assert.deepEqual(await agentOptions(page),[['claude','Claude Code']])
  await showComposer(page)
  await waitComposerAgents(page,['claude'])
  const failed=join(page.secondary.dir,'agent-status-codex')
  await writeFile(failed,'failed')
  await openFixtureActivity(page,'Outro ambiente')
  await waitAgentText(page,'Não foi possível verificar todos os agentes.')
  assert.equal(await page.eval(dialog=>[...document.querySelectorAll(dialog+' li')].find(row=>
    row.querySelector('strong')?.textContent==='Codex')?.querySelector('p')?.textContent,agentDialog),'Falha na verificação')
  await waitComposerAgents(page,[])
  const {inventory}=await packCommand(page,'providers.status',page.secondary.scope)
  assert.equal(inventory.environmentId,'secondary')
  assert.equal(inventory.status,'failed')
  assert.equal(inventory.clients.find(client=>client.id==='claude')?.status,'missing')
  await removeFile(failed)
  await writeFile(join(page.secondary.dir,'agent-present-codex'),'externo')
  await clickAgentButton(page,'Detectar novamente')
  await waitAgentText(page,'Codex disponível')
  await clickAgentButton(page,'Concluir')
  await waitComposerAgents(page,['codex'])
  await openUsage(page)
  await expectUsageAgents(page,['codex'])
  await page.key('Escape')
  await openAgentSettings(page)
  assert.deepEqual(await agentOptions(page),[['codex','Codex']])
  await showComposer(page)
  await openFixtureActivity(page,'Desktop test')
  await waitComposerAgents(page,['claude'])
  assert.deepEqual(await agentAttempts(page),[])
  assert.deepEqual(await agentAttempts(page.secondary),[])
})

test('PACK-061 Cliente sem login sinaliza autenticação',async t=>{
  const page=await desktop(t,'setup-protocols')
  await openAgentSettings(page)
  const ready=['opencode','OpenCode']
  const signedOut=[['claude','Claude Code'],['codex','Codex'],['antigravity','Google Antigravity'],['copilot','GitHub Copilot']]
  const options=[...signedOut.slice(0,2).map(([id,name])=>[id,name+' · Autenticação pendente']),ready,
    ['antigravity','Google Antigravity · Autenticação pendente'],['copilot','GitHub Copilot · Autenticação pendente']]
  await waitSettingsAgent(page,'opencode','ready')
  assert.deepEqual(await agentOptions(page),[ready])
  for(const [id] of signedOut)await waitSettingsAgent(page,id,'login')
  for(const [id,name] of signedOut)assert.ok(await page.eval((s,id,label)=>{
    const row=document.querySelector(s+` [data-agent-provider="${id}"]`)
    return row.querySelector('input').disabled&&[...row.querySelectorAll('button')].some(button=>button.textContent===label&&!button.disabled)
  },settingsAgentList,id,'Entrar em '+name))
  await showComposer(page)
  await waitComposerAgents(page,options.map(([id])=>id))
  assert.deepEqual(await composerAgentOptions(page),options)
  await openUsage(page)
  await expectUsageAgents(page,['claude','codex','copilot','opencode','antigravity'])
  for(const [id,name] of signedOut)assert.deepEqual(await page.eval(s=>{
    const row=document.querySelector(s)
    return [row.querySelector('h3')?.textContent,row.querySelector('p')?.textContent,!!row.querySelector('dl, time')]
  },row(id)),[name,'Autenticação pendente',false])
  assert.ok(await usageClientState(page,'opencode','OpenCode','Nenhuma assinatura identificada'))
})

test('PACK-057 Configurações lista todos os agentes e o composer e o rodapé exibem os detectados',async t=>{
  const page=await usagePage(t,'usage-inventory')
  await continueWithoutAgent(page)
  await openAgentSettings(page)
  await writeFile(join(page.dir,'agent-present-claude'),'externo')
  await writeFile(join(page.dir,'agent-status-opencode'),'login')
  await writeFile(join(page.dir,'agent-status-copilot'),'failed')
  await writeFile(join(page.dir,'agent-status-codex'),'incompatible')
  await rescanAgents(page)
  const options=[['claude','Claude Code'],['opencode','OpenCode · Autenticação pendente']]
  const disabled=[['codex','incompatible'],['opencode','login'],['antigravity','missing'],['copilot','failed']]
  assert.deepEqual(await agentOptions(page),[['claude','Claude Code']])
  assert.deepEqual(await disabledAgentOptions(page),disabled)
  await evidence(page,'settings-agents-inline')
  await showComposer(page)
  await waitComposerAgents(page,['claude','opencode'])
  assert.deepEqual(await composerAgentOptions(page),options)
  await openUsage(page)
  await expectUsageAgents(page,['claude','opencode'])
  assert.match(await page.eval(()=>document.querySelector('.subscription-detail [data-provider=opencode]').textContent),/Autenticação pendente/)
  const requests=(await usageRequests(page)).filter(entry=>entry.state==='requested')
  assert.ok(requests.length>0)
  assert.ok(requests.every(entry=>entry.provider==='claude'&&entry.environmentId==='test'))
})

test('Trocar de atividade no mesmo ambiente preserva o inventário e o uso das assinaturas',async t=>{
  const page=await usagePage(t,'usage-inventory')
  await continueWithoutAgent(page)
  await writeFile(join(page.dir,'agent-present-claude'),'externo')
  await openAgentSettings(page)
  await rescanAgents(page)
  await showComposer(page)
  await waitComposerAgents(page,['claude'])
  await packCommand(page,'workspace.create',{environmentId:page.scope.environmentId},{title:'Outra atividade',selection:[],accessMode:'full-access'})
  await waitFor(page,()=>document.querySelector('footer[aria-busy=false] [data-provider=claude]')?.textContent.includes('87%'))
  const generation=async()=>(await packCommand(page,'providers.status',page.scope)).inventory.generation
  const before=await generation()
  const reads=await usageRequests(page)
  await page.eval(()=>{
    const footer=document.querySelector('.subscription-footer')
    const observer=new MutationObserver(()=>{footer.dataset.reloaded='true'})
    observer.observe(footer,{attributeFilter:['aria-busy'],childList:true,subtree:true,characterData:true})
  })
  for(const title of ['Outra atividade','Desktop test']){
    await openFixtureActivity(page,title)
    await waitComposerAgents(page,['claude'])
    await waitFor(page,()=>document.querySelector('footer[aria-busy=false] [data-provider=claude]')?.textContent.includes('87%'))
    assert.equal(await generation(),before)
    assert.deepEqual(await usageRequests(page),reads)
    assert.equal(await page.eval(()=>document.querySelector('.subscription-footer').dataset.reloaded),undefined)
  }
  await openUsage(page)
  await usageState(page,'new')
  assert.match(await page.eval(()=>document.querySelector('footer [data-provider=claude]').textContent),/92%/)
})

test('PACK-062 Adicionar e remover atualiza os três menus',async t=>{
  const page=await usagePage(t,'usage-inventory')
  await continueWithoutAgent(page)
  await openAgentSettings(page)
  const blocked=join(page.dir,'usage-block-codex')
  await writeFile(blocked,'pause')
  try{
    await writeFile(join(page.dir,'agent-install-login'),'pendente')
    await clickAgentControl(page,settingsAgentList+' [data-install-agent=codex]')
    await clickAgentButton(page,'Instalar Codex')
    await waitSettingsAgent(page,'codex','login')
    assert.ok(await page.eval(s=>document.querySelector(s+' [data-agent-provider=codex] input').disabled,settingsAgentList))
    await clickAgentControl(page,settingsAgentList+' [data-agent-provider=codex] button','Entrar em Codex')
    await waitAgentText(page,'Autenticação concluída.')
    await clickAgentButton(page,'Fechar')
    await waitSettingsAgent(page,'codex','ready')
    assert.deepEqual(await agentOptions(page),[['codex','Codex']])
    await showComposer(page)
    await waitComposerAgents(page,['codex'])
    await openUsage(page)
    await t.waitFor(async()=>assert.ok((await usageRequests(page)).some(entry=>entry.provider==='codex'&&entry.state==='requested')))
    await expectUsageAgents(page,['codex'])
    assert.ok(await usageClientState(page,'codex','Codex','Consultando assinaturas…'))
    await page.key('Escape')
    await waitFor(page,()=>!document.querySelector('.subscription-detail'))
    await openAgentSettings(page)
    await removeFile(join(page.dir,'agent-present-codex'))
    await removeFile(join(page.dir,'agent-status-codex'))
    await writeFile(join(page.dir,'agent-present-copilot'),'externo')
    await rescanAgents(page)
    assert.deepEqual(await agentOptions(page),[['copilot','GitHub Copilot']])
    await showComposer(page)
    await waitComposerAgents(page,['copilot'])
    await openUsage(page)
    await expectUsageAgents(page,['copilot'])
    await page.eval(()=>{
      const footer=document.querySelector('.subscription-footer')
      const watch=new MutationObserver(()=>{
        if(footer.querySelector('[data-provider=codex],[data-agent-client=codex]'))footer.dataset.staleAgent='codex'
      })
      watch.observe(footer,{childList:true,subtree:true})
    })
    await removeFile(blocked)
    await t.waitFor(async()=>assert.ok((await usageRequests(page)).some(entry=>entry.provider==='codex'&&entry.state==='returned')))
    await clickAgentControl(page,'.subscription-detail [aria-label="Atualizar assinaturas"]')
    await waitFor(page,()=>document.querySelector('footer')?.getAttribute('aria-busy')==='false')
    await expectUsageAgents(page,['copilot'])
    assert.match(await page.eval(s=>document.querySelector(s).textContent,row('copilot')),/fixture.*0 créditos/)
    const error=join(page.dir,'usage-error-copilot')
    await writeFile(error,'offline')
    await clickAgentControl(page,'.subscription-detail [aria-label="Atualizar assinaturas"]')
    await waitFor(page,()=>document.querySelector('.subscription-detail [data-agent-client=copilot] p')?.textContent==='Uso indisponível')
    assert.ok(await usageClientState(page,'copilot','GitHub Copilot','Uso indisponível'))
    await removeFile(error)
    await usageState(page,'none')
    assert.ok(await usageClientState(page,'copilot','GitHub Copilot','Nenhuma assinatura identificada'))
    assert.equal(await page.eval(()=>document.querySelector('.subscription-footer').dataset.staleAgent),undefined)
    assert.deepEqual([...new Set((await usageRequests(page)).map(entry=>entry.provider))].sort(),['codex','copilot'])
    assert.deepEqual(await agentAttempts(page),[{id:'codex',environment:'test'}])
  }finally{await removeFile(blocked,{force:true})}
})

test('PACK-070 Progresso impede uma segunda instalação',async t=>{
  const page=await desktop(t,'setup')
  const pause=join(page.dir,'agent-install-pause')
  await writeFile(pause,'pause')
  await clickAgentButton(page,'Instalar Codex')
  await clickAgentButton(page,'Instalar Codex')
  await waitAgentText(page,'Instalando Codex…')
  assert.equal(await page.eval(dialog=>document.querySelector(dialog+' [data-install-agent="codex"]').disabled,agentDialog),true)
  await clickAgentControl(page,agentDialog+' [data-install-agent="codex"]')
  assert.deepEqual(await agentAttempts(page),[{id:'codex',environment:'test'}])
  await removeFile(pause)
  await waitAgentText(page,'Codex disponível')
  await clickAgentButton(page,'Concluir')
  await waitFor(page,dialog=>!document.querySelector(dialog),agentDialog)
  assert.deepEqual(await agentAttempts(page),[{id:'codex',environment:'test'}])
})

test('PACK-072 Login oficial dispensa digitação de comandos',async t=>{
  const page=await desktop(t,'setup')
  const trace=join(page.dir,'agent-login.log')
  await writeFile(join(page.dir,'agent-install-login'),'pendente')
  await clickAgentButton(page,'Instalar Codex')
  await clickAgentButton(page,'Instalar Codex')
  await waitAgentText(page,'Autenticação pendente')
  assert.deepEqual(await agentAttempts(page),[{id:'codex',environment:'test'}])
  await assert.rejects(readFile(trace),{code:'ENOENT'})
  await clickAgentButton(page,'Entrar em Codex')
  await waitFor(page,()=>document.querySelector('.agent-setup-terminal .xterm'))
  await waitAgentText(page,'Autenticação concluída.')
  assert.equal(await readFile(trace,'utf8'),'codex login\n')
  await clickAgentButton(page,'Fechar')
  await waitAgentText(page,'Codex disponível')
  await clickAgentButton(page,'Concluir')
  await waitComposerAgents(page,['codex'])
})

test('PACK-073 Falha traduzida permite tentar de novo ou continuar',async t=>{
  const runs=[
    ['pt-BR','Instalar Codex','Instalar Codex','O cliente instalado não conseguiu iniciar neste ambiente.',
      'Tentar instalar Codex novamente','Continuar sem agente','Codex disponível'],
    ['en','Install Codex','Install Codex','The installed client could not start in this environment.',
      'Retry installing Codex','Continue without an agent','Codex available'],
  ]
  for(const [locale,install,confirm,error,retry,proceed,complete] of runs){
    const page=await desktop(t,'setup',{locale})
    const failure=join(page.dir,'agent-install-fail')
    await writeFile(failure,'failure')
    await clickAgentButton(page,install)
    await clickAgentButton(page,confirm)
    await waitAgentText(page,error)
    assert.ok(await page.eval((dialog,proceed)=>[...document.querySelectorAll(dialog+' button')].some(button=>button.textContent===proceed&&!button.disabled),agentDialog,proceed))
    assert.deepEqual(await agentAttempts(page),[{id:'codex',environment:'test'}])
    await removeFile(failure)
    await clickAgentButton(page,retry)
    await clickAgentButton(page,confirm)
    await waitAgentText(page,complete)
    assert.deepEqual(await agentAttempts(page),[{id:'codex',environment:'test'},{id:'codex',environment:'test'}])
  }
  for(const [locale,install,confirm,installing,cancel,cancelled,retry,integrity,proceed] of [
    ['pt-BR','Instalar Codex','Instalar Codex','Instalando Codex…','Cancelar instalação',
      'A instalação foi interrompida.','Tentar instalar Codex novamente',
      'O cliente baixado falhou na verificação de integridade.','Continuar sem agente'],
    ['en','Install Codex','Install Codex','Installing Codex…','Cancel installation',
      'The installation was interrupted.','Retry installing Codex',
      'The downloaded client failed its integrity check.','Continue without an agent'],
  ]){
    const page=await desktop(t,'setup',{locale})
    const pause=join(page.dir,'agent-install-pause')
    await writeFile(pause,'pause')
    await clickAgentButton(page,install)
    await clickAgentButton(page,confirm)
    try{
      await waitAgentText(page,installing)
      await t.waitFor(async()=>assert.deepEqual(await agentAttempts(page),[{id:'codex',environment:'test'}]))
      await clickAgentButton(page,cancel)
      await waitAgentText(page,cancelled)
    }finally{await removeFile(pause,{force:true})}
    await writeFile(join(page.dir,'agent-install-fail'),'integrity')
    await clickAgentButton(page,retry)
    await clickAgentButton(page,confirm)
    await waitAgentText(page,integrity)
    assert.ok(await page.eval((dialog,label)=>[...document.querySelectorAll(dialog+' button')].some(button=>
      button.textContent===label&&!button.disabled),agentDialog,retry))
    await clickAgentButton(page,proceed)
    await waitFor(page,dialog=>!document.querySelector(dialog)&&document.querySelector('.composer-field textarea'),agentDialog)
    assert.deepEqual(await agentAttempts(page),[{id:'codex',environment:'test'},{id:'codex',environment:'test'}])
    await waitComposerAgents(page,[])
  }
})

test('PACK-074 Nova detecção não inicia instalação',async t=>{
  const page=await desktop(t,'setup')
  await waitAgentText(page,'Nenhum cliente de agente encontrado')
  await writeFile(join(page.dir,'agent-present-opencode'),'external')
  await clickAgentButton(page,'Detectar novamente')
  await waitAgentText(page,'OpenCode disponível')
  assert.deepEqual(await agentAttempts(page),[])
  await clickAgentButton(page,'Concluir')
  await waitFor(page,dialog=>!document.querySelector(dialog),agentDialog)
})
