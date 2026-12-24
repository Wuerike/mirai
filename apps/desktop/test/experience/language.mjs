import assert from 'node:assert/strict'
import { rm as removeFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { desktop, waitFor } from '../harness.mjs'
import { captureReview, clickProjectAction, confirmRealReview, handoffButton, languageSettings, message, meter, openRealReview, searchShortcuts, selectEnglish, settingsScreen, usagePage } from './shared.mjs'

test('REV LOC-02 preferência antiga abre no idioma salvo e a escolha em Aparência e idioma persiste',async t=>{
  const page=await desktop(t,'usage',{locale:null})
  // Simulate a legacy profile before the JSONC migration.
  await waitFor(page,()=>document.querySelector('.rail-settings'))
  await removeFile(join(page.dir,'electron','settings.json'))
  await page.eval(()=>localStorage.setItem('mirai.locale.v1','pt-BR'))
  await page.restart()
  await waitFor(page,()=>document.querySelector('[aria-label="Configurações"]'))
  await page.eval(()=>document.querySelector('.rail-settings').click())
  assert.deepEqual(await page.eval(()=>[document.documentElement.lang,document.querySelector('.settings-detail h1').innerText,
    !!document.querySelector('[data-preference=locale]')]),['pt-BR','Sessões',false])
  await settingsScreen(page,'appearance')
  const labels=()=>page.eval(()=>{
    const field=document.querySelector('[data-preference=locale]')
    return [document.querySelector('.settings-detail h1').innerText,field.labels[0].firstChild.textContent,field.value]
  })
  assert.deepEqual(await labels(),['Aparência e idioma','Idioma','pt-BR'])
  await selectEnglish(page)
  assert.deepEqual(await labels(),['Appearance and language','Language','en'])
  await captureReview(page,'idioma.png')
  await page.restart()
  await languageSettings(page)
  assert.deepEqual(await labels(),['Appearance and language','Language','en'])
  assert.deepEqual((await page.menu()).map(item=>item.label),['File','Edit','View','Window'])
})

async function verifyEnglishTitleAnnouncements(page) {
  const suggestion='[aria-label="Rename your session"]'
  for(const [action,announcement] of [['Análise da atividade arquivada','Title accepted.'],['Set another name','Title saved.'],['Dismiss','Suggestion dismissed.']]){
    if(action!=='Análise da atividade arquivada'){
      await page.eval(()=>document.querySelector('button[aria-label="New tab"]').click())
      await waitFor(page,()=>document.querySelector('.new-tab-menu [role=menuitem]'))
      await page.eval(()=>[...document.querySelectorAll('.new-tab-menu [role=menuitem]')].find(el=>el.innerText==='New session').click())
      await waitFor(page,()=>document.querySelector('.chat-start'))
      await message(page,'AUTOR sugestão '+(action==='Set another name'?'Edit':action))
    }
    await waitFor(page,s=>document.querySelector(s),suggestion)
    await page.eval((s,label)=>[...document.querySelectorAll(s+' button')].find(el=>el.innerText===label).click(),suggestion,action)
    if(action==='Set another name'){
      await waitFor(page,s=>document.activeElement.matches(s+' input'),suggestion)
      await page.type('Nome editado')
      await page.eval(s=>document.querySelector(s+' button[type=submit]').click(),suggestion)
    }
    await waitFor(page,()=>!document.querySelector('.title-suggestion') && document.activeElement===document.querySelector('.composer-field textarea'))
    assert.equal(await page.eval(announcement=>[...document.querySelectorAll('.conversation-body [role=status]')].find(el=>el.textContent===announcement)?.textContent,announcement),announcement)
  }
  await page.eval(()=>[...document.querySelectorAll('.workspace-tab [role=tab]')].find(tab=>tab.title==='Análise da atividade arquivada').click())
  await waitFor(page,()=>document.querySelector('.user-bubble')?.textContent==='AUTOR literal')
}

test('REV LOC-03 novas ações contagens avisos e estados aparecem em inglês preservando texto de terceiros',async t=>{
  const page=await usagePage(t,'usage-scripted')
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await message(page,'AUTOR literal')
  await waitFor(page,()=>[...document.querySelectorAll('.md-block p')].some(el=>el.innerText==='Atividade arquivada'))
  const transcript=()=>page.eval(()=>[document.querySelector('.user-bubble')?.textContent,document.querySelector('.md-block p')?.innerText])
  const original=await transcript()
  assert.deepEqual(original,['AUTOR literal','Atividade arquivada'])
  await languageSettings(page)
  await selectEnglish(page)
  await settingsScreen(page,'shortcuts')
  await waitFor(page,()=>document.querySelector('[data-command="tabs.next"]'))
  assert.match(await page.eval(()=>document.querySelector('.shortcut-count').innerText),/^\d+ commands found$/)
  await searchShortcuts(page,'Move separator left')
  await waitFor(page,()=>document.querySelectorAll('[data-command-id]').length===1)
  assert.deepEqual(await page.eval(()=>[document.querySelector('[data-command]').dataset.command,
    document.querySelector('.shortcut-count[role=status]').textContent]),['resize.left','1 command found'])
  await searchShortcuts(page,'zzzz-not-a-shortcut')
  await waitFor(page,()=>document.querySelector('.shortcut-count')?.textContent==='No commands found')
  await page.eval(()=>[...document.querySelectorAll('.settings-detail button')].find(el=>el.textContent==='Clear search').click())
  await page.eval(()=>document.querySelector('[data-command="tabs.next"] button').click())
  await page.eval(()=>document.querySelector('[data-special-key]').click())
  assert.equal(await page.eval(()=>document.querySelector('[data-shortcut-editor] [role=status]').textContent),'Press the next special key: Enter, Tab, Escape or Backspace.')
  await page.eval(()=>[...document.querySelectorAll('[data-shortcut-editor] button')].find(button=>button.textContent==='Cancel').click())
  await page.eval(()=>document.querySelector('[aria-label="Activities"]').click())
  await waitFor(page,()=>document.querySelector('.md-block p'))
  assert.deepEqual(await transcript(),original)
  await verifyEnglishTitleAnnouncements(page)
  await openRealReview(page,'opencode','modelo-opencode')
  assert.deepEqual(await page.eval(()=>[
    document.querySelector('.picker-review h2').textContent,
    document.querySelector('.picker-review legend').textContent,
    ...[...document.querySelectorAll('.picker-review-mode strong')].map(node=>node.textContent),
    document.querySelector('.picker-review .primary').textContent,
  ]),['Review agent switch','How should the context be passed?','Summary','History','Confirm switch'])
  assert.equal(await page.eval(()=>!!document.querySelector('.picker-review textarea')),false)
  await confirmRealReview(page,'summary')
  await waitFor(page,()=>document.querySelector('.picker-handoff-status[data-state=delivered] blockquote')?.textContent.includes('Atividade arquivada'))
  await openRealReview(page,'claude','modelo-claude')
  assert.match(await page.eval(()=>document.querySelector('.picker-review-route').textContent),/Resume conversation/)
  await writeFile(join(page.dir,'falha-retomada'),'')
  await confirmRealReview(page,'history')
  await waitFor(page,()=>document.querySelector('.picker-handoff-status[data-state=resume_failed]'))
  await handoffButton(page,'Review new conversation')
  await waitFor(page,()=>document.querySelector('.picker-review-route')?.textContent.includes('New conversation'))
  await page.key('Escape')
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('.picker-review'))
  await page.eval(s=>document.querySelector(s).click(),meter)
  await waitFor(page,()=>document.querySelector('dialog[aria-label="Subscription usage"]'))
  assert.match(await page.eval(s=>document.querySelector(s).getAttribute('aria-description'),meter),/Claude Code 87% · Current · High usage/)
  assert.match(await page.eval(()=>document.querySelector('.subscription-detail').innerText),/13 credits/)
  assert.equal(await page.eval(()=>document.querySelector('.subscription-detail .dialog-actions button').ariaLabel),'Refresh subscriptions')
  await page.key('Escape')
  await page.eval(()=>document.querySelector('button[data-activity-manage]').click())
  await waitFor(page,()=>document.querySelector('form[aria-label="Add project"]')?.innerText.includes('No registered projects.'))
  await clickProjectAction(page,'Register project')
  await waitFor(page,()=>document.querySelector('.clone-form [data-folder-trigger]')?.innerText==='Choose folders')
})
