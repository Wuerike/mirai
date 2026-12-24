import { themeIds } from '../appearance.mjs'
import assert from 'node:assert/strict'
import { readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { desktop, waitFor } from '../harness.mjs'
import { watchAuthorization } from '../../packaging/update-smoke.mjs'
import { clickCenter, message, reviewTheme, settingsScreen } from './shared.mjs'

const updateButton = '.update-notice'
const updateAction = name => '.update-panel [data-update-action="'+name+'"]'
const updateText = page => page.eval(()=>document.querySelector('.update-panel')?.innerText)
const clickUpdate = async (page,name) => {
  await waitFor(page,s=>document.querySelector(s),updateAction(name))
  await clickCenter(page,updateAction(name))
}
async function openOffer(t) {
  const page = await desktop(t,'scripted',{updates:true})
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await page.updates({offer:true})
  await waitFor(page,()=>document.querySelector('.update-notice'))
  await clickCenter(page,updateButton)
  await waitFor(page,()=>document.querySelector('.update-panel'))
  return page
}
async function downloadOffer(t,work={}) {
  const page = await openOffer(t)
  await clickUpdate(page,'download')
  await waitFor(page,()=>document.querySelector('.update-notice').innerText==='Baixando 25%')
  await page.updates({work,finish:true})
  await waitFor(page,()=>document.querySelector('.update-panel [data-update-action=install]'))
  return page
}

test('NOTICE-01 uma versão elegível exibe Nova versão no rodapé sem roubar o foco', async t => {
  const page = await desktop(t,'scripted',{updates:true})
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await page.eval(()=>document.querySelector('.composer-field textarea').focus())
  await page.type('rascunho da conversa')
  assert.equal(await page.eval(()=>!!document.querySelector('.update-notice')),false)
  await page.updates({offer:true})
  await waitFor(page,()=>document.querySelector('footer .update-notice'))
  assert.deepEqual(await page.eval(()=>[document.querySelector('footer .update-notice').innerText,
    document.activeElement===document.querySelector('.composer-field textarea'),document.activeElement.value,!!document.querySelector('.update-panel')]),
    ['Nova versão 0.3.0',true,'rascunho da conversa',false])
  assert.equal((await page.updates()).downloads,0)
})

test('NOTICE-02 clicar no rodapé abre acima dele versões, plataforma, MB e ações sem sair da conversa', async t => {
  const page = await openOffer(t)
  const text = await updateText(page)
  for (const value of ['Mirai 0.3.0 disponível','Versão instalada · 0.2.0','Windows x64 · .exe · 4 MB',
    'Ver novidades','Lembrar amanhã','Baixar · 4 MB']) assert.ok(text.includes(value),text)
  assert.ok(await page.eval(()=>{
    const panel=document.querySelector('.update-panel'),button=document.querySelector('.update-notice')
    const box=panel.getBoundingClientRect()
    return box.bottom < button.getBoundingClientRect().top && box.left>0 && box.right<=innerWidth && box.top>0 &&
      !panel.matches(':modal') && !!document.querySelector('.composer-field textarea') && !!document.querySelector('footer [aria-label$="Abrir uso das assinaturas"]')
  }))
})

test('NOTICE-03 fechar, Escape e segundo clique devolvem foco ao aviso sem adiar', async t => {
  const page = await openOffer(t)
  for (const method of ['button','Escape','toggle']) {
    if (method!=='button') await clickCenter(page,updateButton)
    await waitFor(page,()=>document.activeElement.matches('.update-panel .icon-button'))
    if (method==='button') await clickCenter(page,'.update-panel .icon-button')
    else if (method==='Escape') await page.key('Escape')
    else await clickCenter(page,updateButton)
    await waitFor(page,()=>!document.querySelector('.update-panel'))
    assert.deepEqual(await page.eval(async()=>[document.activeElement.className,(await window.mirai.updates.snapshot()).deferred]),['update-notice',false])
  }
})

test('NOTICE-04 Ver novidades abre a tag oferecida no navegador pelo repositório oficial', async t => {
  const page = await openOffer(t)
  await clickUpdate(page,'notes')
  const result=await page.updates()
  assert.deepEqual(result.notes,['https://github.com/Wuerike/mirai/releases/tag/v0.3.0'])
  assert.equal(result.downloads,0)
  assert.ok((await updateText(page)).includes('Mirai 0.3.0'))
})

test('adiar oculta só a oferta atual e o aviso volta no vencimento sem reabrir', async t => {
  const page = await openOffer(t)
  await clickUpdate(page,'defer')
  await waitFor(page,()=>!document.querySelector('.update-notice'))
  assert.equal(await updateText(page),undefined)
  await page.updates({advance:24*3600000-1})
  assert.equal(await page.eval(()=>!!document.querySelector('.update-notice')),false)
  await page.updates({advance:1})
  await waitFor(page,()=>document.querySelector('.update-notice')?.innerText==='Nova versão 0.3.0')
  assert.equal(await updateText(page),undefined)
  await clickCenter(page,updateButton)
  await clickUpdate(page,'defer')
  await page.updates({version:'0.4.0',offer:true})
  await waitFor(page,()=>document.querySelector('.update-notice')?.innerText==='Nova versão 0.4.0')
})

test('o ensaio de autorização detecta campos ou prompts mesmo quando desaparecem do painel',async t=>{
  const page=await openOffer(t)
  await page.eval(watchAuthorization)
  const status=()=>page.eval(()=>localStorage.getItem('smoke-authorization'))
  await clickUpdate(page,'download')
  await waitFor(page,()=>document.querySelector('.update-panel progress')?.value===1000000)
  await page.updates({finish:true})
  await waitFor(page,()=>document.querySelector('.update-panel [data-update-action=install]:enabled'))
  assert.equal(await status(),'watching')
  for (const kind of ['text','password','prompt']) {
    await page.eval(kind=>{
      localStorage.setItem('smoke-authorization','watching')
      if (kind==='prompt') return window.prompt()
      const field=document.createElement('input')
      field.type=kind
      const parent=kind==='text' ? document.querySelector('.update-panel') : document.body
      parent.append(field)
      field.remove()
    },kind)
    assert.equal(await status(),'unexpected')
  }
})

test('NOTICE-08 a desconexão do serviço preserva aviso, detalhes e consulta', async t => {
  const page = await openOffer(t)
  await writeFile(join(page.dir,'restart-declined'),'')
  await page.restart()
  await page.updates({offer:true})
  await waitFor(page,()=>document.querySelector('.update-notice') && document.querySelector('.main-notice'))
  assert.equal(await page.eval(()=>!!document.querySelector('.usage-title')),false)
  await clickCenter(page,updateButton)
  await waitFor(page,()=>document.querySelector('.update-panel'))
  assert.match(await updateText(page),/0\.3\.0 disponível/)
  await page.eval(()=>window.mirai.updates.act('check'))
  assert.equal((await page.updates()).checks,3)
  assert.match(await updateText(page),/Baixar · 4 MB/)
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('.update-panel'))
  await updateSettings(page)
  await page.updates({version:'0.4.0'})
  await clickCenter(page,'[data-update-check]')
  await waitFor(page,()=>document.querySelector('.settings-detail').innerText.includes('0.4.0 disponível'))
  assert.equal((await page.updates()).checks,4)
  assert.equal(await page.eval(()=>!!document.querySelector('.usage-title')),false)
})

test('FETCH-03 o rodapé mostra percentual e o painel compara bytes recebidos e total', async t => {
  const page = await openOffer(t)
  await clickUpdate(page,'download')
  await waitFor(page,()=>document.querySelector('.update-notice').innerText==='Baixando 25%')
  assert.match(await updateText(page),/25%\s*1 de 4 MB/)
  assert.deepEqual(await page.eval(()=>{const p=document.querySelector('.update-panel progress');return [p.value,p.max]}),[1000000,4000000])
  for (const [received,percent] of [[1159999,28],[1160000,29]]) {
    await page.updates({advance:101,received})
    await waitFor(page,n=>document.querySelector('.update-panel progress')?.value===n,received)
    assert.equal(await page.eval(()=>document.querySelector('.update-panel progress').max),4000000)
    assert.equal(await page.eval(()=>document.querySelector('.update-notice').innerText),'Baixando '+percent+'%')
    assert.equal(await page.eval(()=>document.querySelector('.update-panel strong').innerText),percent+'%')
  }
  assert.equal((await page.updates()).downloads,1)
})

test('o painel comunica o limite do GitHub recebido durante a transferência',async t=>{
  const page=await openOffer(t)
  await page.updates({response:'limited'})
  await clickUpdate(page,'download')
  await waitFor(page,()=>document.querySelector('.update-panel [data-update-action=retry]'))
  assert.match(await updateText(page),/Limite de consultas do GitHub atingido\. Disponível às .*\d{2}:\d{2}/)
  assert.equal(await page.eval(()=>document.querySelector('.update-panel [data-update-action=retry]').disabled),true)
})

test('FETCH-04 ocultar o painel mantém o download em curso', async t => {
  const page = await openOffer(t)
  await clickUpdate(page,'download')
  await waitFor(page,()=>document.querySelector('.update-notice').innerText==='Baixando 25%')
  await clickUpdate(page,'close')
  await waitFor(page,()=>!document.querySelector('.update-panel'))
  await message(page,'continuar trabalhando')
  await page.updates({finish:true})
  await waitFor(page,()=>document.querySelector('.update-notice').innerText==='Instalar e reiniciar')
  assert.equal(await updateText(page),undefined)
  assert.equal((await page.updates()).downloads,1)
  assert.ok(await page.eval(()=>document.querySelector('.user-bubble').textContent.includes('continuar trabalhando')))
})

test('FETCH-05 cancelar elimina o parcial e restaura a oferta', async t => {
  const page = await openOffer(t)
  await clickUpdate(page,'download')
  await waitFor(page,()=>document.querySelector('.update-notice').innerText==='Baixando 25%')
  const files=()=>readdir(join(page.dir,'electron','updates'))
  assert.ok((await files()).some(file=>file.endsWith('.part')))
  await clickUpdate(page,'cancel')
  await waitFor(page,()=>document.querySelector('.update-panel [data-update-action=download]'))
  assert.match(await updateText(page),/Baixar · 4 MB/)
  assert.equal((await files()).some(file=>/\.(part|exe)$/.test(file)),false)
})

test('FETCH-09 o pacote verificado aguarda outro clique para instalar', async t => {
  const page = await downloadOffer(t)
  await waitFor(page,()=>document.querySelector('.update-panel [data-update-action=install]:enabled'))
  assert.match(await updateText(page),/Assinatura e arquivo verificados/)
  assert.deepEqual((await page.updates()).installs,[])
  await clickUpdate(page,'install')
  await waitFor(page,()=>document.querySelector('.update-panel h2').innerText==='Preparando o reinício do Mirai')
  await t.waitFor(async()=>assert.deepEqual((await page.updates()).installs,['0.3.0']))
  assert.equal(await page.eval(()=>!!document.querySelector('[data-update-action=install]')),false)
})

test('SAFE-01 turnos e terminais vivos de todas as atividades bloqueiam e exibem contagens por tipo', async t => {
  const page = await downloadOffer(t,{turns:2,terminals:1})
  await waitFor(page,()=>document.querySelector('.update-panel .attention-text')?.innerText.includes('2 agentes'))
  assert.match(await updateText(page),/2 agentes em execução e 1 terminal aberto/)
  assert.ok(await page.eval(()=>document.querySelector('[data-update-action=install]').disabled))
  await clickUpdate(page,'install')
  assert.deepEqual((await page.updates()).installs,[])
  await page.updates({work:{turns:0,terminals:1}})
  await waitFor(page,()=>document.querySelector('.update-panel .attention-text').innerText==='1 terminal aberto')
  assert.ok(await page.eval(()=>document.querySelector('[data-update-action=install]').disabled))
})

test('SAFE-03 o último impedimento libera o botão sem iniciar a instalação', async t => {
  const page = await downloadOffer(t,{terminals:2})
  await waitFor(page,()=>document.querySelector('.update-panel .attention-text')?.innerText==='2 terminais abertos')
  await page.updates({work:{terminals:0}})
  await waitFor(page,()=>document.querySelector('.update-panel [data-update-action=install]:enabled'))
  assert.match(await updateText(page),/Mirai 0\.3\.0 pronto para instalar/)
  assert.deepEqual((await page.updates()).installs,[])
})

test('SAFE-04 Agora não e saída normal preservam o pacote sem instalar', async t => {
  const page = await downloadOffer(t)
  await waitFor(page,()=>document.querySelector('.update-panel [data-update-action=close]')?.innerText==='Agora não')
  await clickUpdate(page,'close')
  await waitFor(page,()=>!document.querySelector('.update-panel'))
  assert.deepEqual((await page.updates()).installs,[])
  await page.restart()
  await waitFor(page,()=>document.querySelector('.update-notice')?.innerText==='Instalar e reiniciar')
  await clickCenter(page,updateButton)
  await waitFor(page,()=>document.querySelector('.update-panel [data-update-action=install]:enabled'))
  assert.match(await updateText(page),/Assinatura e arquivo verificados/)
  assert.deepEqual((await page.updates()).installs,[])
  assert.equal((await page.updates()).downloads,0)
})

async function updateSettings(page) {
  await waitFor(page,()=>document.querySelector('.rail-settings'))
  await page.eval(()=>document.querySelector('.rail-settings').click())
  await waitFor(page,()=>document.querySelector('[data-settings-page=updates]'))
  await settingsScreen(page,'updates')
  await waitFor(page,()=>document.querySelector('[data-update-check]'))
}
const settingsText = page=>page.eval(()=>document.querySelector('.settings-detail').innerText)

test('CHECK-03 a verificação automática permanece ativa sem controle de desativação', async t => {
  const page = await desktop(t,'scripted',{updates:true})
  await updateSettings(page)
  const text = await settingsText(page)
  assert.match(text,/Atualizações/)
  assert.match(text,/ao abrir e a cada 6 horas/)
  assert.match(text,/Nenhuma atualização disponível/)
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.update-settings :is(button,input,select,[role=switch])')].map(el=>el.innerText)),['Verificar agora'])
  await page.updates({advance:6*3600000})
  assert.equal((await page.updates()).checks,2)
})

test('CHECK-04 Verificar agora mostra a consulta pendente e o resultado', async t => {
  const page = await desktop(t,'scripted',{updates:true})
  await updateSettings(page)
  await page.updates({response:'hold',version:'0.3.0'})
  await clickCenter(page,'[data-update-check]')
  await waitFor(page,()=>document.querySelector('[data-update-check]').disabled)
  assert.match(await settingsText(page),/Verificando atualizações/)
  await page.updates({response:'release'})
  await waitFor(page,()=>document.querySelector('.settings-detail [data-update-action=download]'))
  assert.match(await settingsText(page),/Mirai 0\.3\.0 disponível/)
  assert.equal((await settingsText(page)).split("Versão instalada · 0.2.0").length,2)
  assert.equal(await page.eval(()=>document.querySelector('[data-update-check]').disabled),false)
  assert.equal((await page.updates()).downloads,0)
})

test('uma publicação incompatível informa indisponibilidade sem download nem instalação', async t => {
  const page = await desktop(t,'scripted',{updates:true})
  await updateSettings(page)
  await page.updates({response:'missing',version:'0.3.0'})
  await clickCenter(page,'[data-update-check]')
  await waitFor(page,()=>document.querySelector('.settings-detail').innerText.includes('Não há pacote verificado para esta instalação'))
  assert.equal(await page.eval(()=>!!document.querySelector('.update-notice, [data-update-action=download], [data-update-action=install]')),false)
  await page.updates({response:'ok',offer:true})
  await waitFor(page,()=>document.querySelector('.settings-detail [data-update-action=download]'))
  await clickCenter(page,'.settings-detail [data-update-action=download]')
  await waitFor(page,()=>document.querySelector('.settings-detail progress')?.value===1000000)
  await page.updates({finish:true})
  await waitFor(page,()=>document.querySelector('.settings-detail [data-update-action=install]:enabled'))
  await page.updates({response:'missing'})
  await clickCenter(page,'[data-update-check]')
  await waitFor(page,()=>document.querySelector('.settings-detail').innerText.includes('Não há pacote verificado para esta instalação'))
  assert.equal(await page.eval(()=>!!document.querySelector('.update-notice, [data-update-action=install]')),false)
  assert.deepEqual((await page.updates()).installs,[])
})

test('CHECK-09 erro de rede ou 15 s sem resposta mantêm a atividade utilizável e mostram falha', async t => {
  const page = await desktop(t,'scripted',{updates:true})
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  for (const response of ['error','hold']) {
    await updateSettings(page)
    await page.updates({response})
    await clickCenter(page,'[data-update-check]')
    if (response==='hold') {
      await waitFor(page,()=>document.querySelector('[data-update-check]').disabled)
      await page.updates({advance:14999})
      assert.match(await settingsText(page),/Verificando atualizações/)
      await page.updates({advance:1})
    }
    await waitFor(page,()=>document.querySelector('.settings-detail').innerText.includes('Não foi possível verificar'))
    assert.equal(await page.eval(()=>document.querySelector('[data-update-check]').disabled),false)
    await page.eval(()=>document.querySelector('.activity-rail button[aria-label="Atividades"]').click())
    await waitFor(page,()=>document.querySelector('.composer-field textarea'))
    await message(page,'A conversa continua '+response)
    assert.ok(await page.eval(text=>document.querySelector('main').innerText.includes(text),'A conversa continua '+response))
  }
  const cached=await downloadOffer(t)
  await writeFile(join(cached.dir,'fixture-pending'),'')
  await cached.restart()
  await updateSettings(cached)
  await waitFor(cached,()=>document.querySelector('.settings-detail [data-update-action=install]:disabled'))
  await cached.updates({advance:14999})
  assert.match(await settingsText(cached),/Verificando atualizações/)
  await cached.updates({advance:1})
  await waitFor(cached,()=>document.querySelector('.settings-detail').innerText.includes('Não foi possível verificar'))
  assert.equal(await cached.eval(()=>document.querySelector('[data-update-check]').disabled),false)
})

test('NOTICE-06 Configurações mantém acessível a oferta adiada', async t => {
  const page = await openOffer(t)
  await clickUpdate(page,'defer')
  await waitFor(page,()=>!document.querySelector('.update-notice'))
  await updateSettings(page)
  await waitFor(page,()=>document.querySelector('.settings-detail [data-update-action=download]'))
  assert.match(await settingsText(page),/Mirai 0\.3\.0 disponível/)
  assert.equal((await settingsText(page)).split("Versão instalada · 0.2.0").length,2)
  assert.equal(await page.eval(()=>!!document.querySelector('.update-notice, [data-update-action=defer]')),false)
  await page.eval(()=>document.querySelector('.settings-detail [data-update-action=notes]').scrollIntoView({block:'nearest'}))
  await clickCenter(page,'.settings-detail [data-update-action=notes]')
  await t.waitFor(async()=>assert.deepEqual((await page.updates()).notes,['https://github.com/Wuerike/mirai/releases/tag/v0.3.0']))
  await clickCenter(page,'.settings-detail [data-update-action=download]')
  await waitFor(page,()=>document.querySelector('.settings-detail progress')?.value===1000000)
  assert.match(await settingsText(page),/1 de 4 MB/)
  assert.equal(await page.eval(()=>document.querySelector('.update-notice')?.innerText),'Baixando 25%')
  await clickCenter(page,'.settings-detail [data-update-action=cancel]')
  await waitFor(page,()=>document.querySelector('.settings-detail [data-update-action=download]'))
  assert.equal(await page.eval(()=>!!document.querySelector('.update-notice')),false)
})

function visibleActions(page,selector) {
  return page.eval(s=>[...document.querySelectorAll(s)].map(el=>{
    const {x,y,right,bottom,height,width}=el.getBoundingClientRect()
    if (x<0 || y<0 || right>innerWidth || bottom>innerHeight || width<=0 || height<=0 ||
      el.scrollWidth>el.clientWidth || (!el.disabled && !el.contains(document.elementFromPoint(x+width/2,y+height/2)))) return 'clipped'
    return el.innerText
  }),selector)
}

async function focusUpdate(page,action) {
  await page.eval(name=>document.querySelector('.update-panel [data-update-action="'+name+'"]').focus(),action)
  assert.equal(await page.eval(()=>document.activeElement.dataset.updateAction),action)
}

async function keyboardInstall(t,locale,theme,size) {
  const page=await desktop(t,'scripted',{updates:true,locale})
  await updateSettings(page)
  await reviewTheme(page,theme)
  await page.resize(size)
  await page.updates({offer:true,response:'offline'})
  await waitFor(page,([w,h])=>innerWidth===w && innerHeight===h && document.querySelector('.update-notice'),size)
  const pt=locale==='pt-BR'
  const install=pt?'Instalar e reiniciar':'Install and restart'
  const buttons=()=>visibleActions(page,'.update-panel [data-update-action]')
  const header=()=>waitFor(page,()=>document.activeElement.matches('.update-panel .icon-button'))
  await page.eval(()=>document.querySelector('.update-notice').focus())
  await page.key('Enter')
  await header()
  for (const action of ['notes','defer','download']) await focusUpdate(page,action)
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.update-panel [data-update-action=retry]'))
  assert.deepEqual(await buttons(),[pt?'Tentar de novo':'Try again'])
  await header()
  await focusUpdate(page,'retry')
  await page.updates({response:'ok'})
  await page.key('Enter')
  await waitFor(page,()=>document.querySelector('.update-panel progress')?.value===1000000)
  assert.equal((await page.updates()).downloads,2)
  await page.updates({work:{turns:1,terminals:1},finish:true})
  await waitFor(page,()=>document.querySelector('.update-panel [data-update-action=install]:disabled'))
  assert.deepEqual(await buttons(),[pt?'Voltar à atividade':'Back to activity',install])
  await header()
  await focusUpdate(page,'close')
  await page.key('Enter')
  await waitFor(page,()=>document.activeElement.matches('.update-notice'))
  await page.key('Enter')
  await header()
  await page.updates({work:{turns:0,terminals:0}})
  await waitFor(page,()=>document.querySelector('.update-panel [data-update-action=install]:enabled'))
  assert.deepEqual(await buttons(),[pt?'Agora não':'Not now',install])
  await focusUpdate(page,'close')
  await page.key('Enter')
  await waitFor(page,()=>document.activeElement.matches('.update-notice'))
  assert.deepEqual((await page.updates()).installs,[])
  await page.key('Enter')
  await header()
  await focusUpdate(page,'close')
  await focusUpdate(page,'install')
  await page.key('Enter')
  await t.waitFor(async()=>assert.deepEqual((await page.updates()).installs,['0.3.0']))
}

test('NOTICE-09 teclado, dois idiomas e seis temas mantêm ações acessíveis em 700x480 e 1280x840', async t => {
  const sizes=[[1280,840],[700,480]]
  for (const locale of ['pt-BR','en']) {
    const page = await desktop(t,'scripted',{updates:true,locale})
    await updateSettings(page)
    await page.updates({offer:true})
    const pt=locale==='pt-BR'
    for (const theme of themeIds) {
      await page.resize([1280,840])
      await reviewTheme(page,theme)
      await settingsScreen(page,'updates')
      for (const size of sizes) {
        await page.resize(size)
        await waitFor(page,([w,h])=>innerWidth===w && innerHeight===h &&
          !!document.querySelector('.shell[data-nav-collapsed]')===(w===700) &&
          document.querySelector('.settings-detail [data-update-action=download]'),size)
        const visible = selector=>visibleActions(page,selector)
        const actions=pt ? ['Ver novidades','Lembrar amanhã','Baixar · 4 MB'] : ['Release notes','Remind me tomorrow','Download · 4 MB']
        assert.deepEqual(await visible('.update-settings button'),[pt?'Verificar agora':'Check now',...actions])
        assert.deepEqual(await visible('.update-notice'),[pt?'Nova versão 0.3.0':'New version 0.3.0'])
        await page.eval(()=>document.querySelector('.update-notice').focus())
        await page.key('Enter')
        await waitFor(page,()=>document.activeElement.matches('#update-settings'))
        await page.resize([1280,840])
        await settingsScreen(page,'appearance')
        await page.resize(size)
        await waitFor(page,()=>document.querySelector('.update-notice[aria-haspopup=dialog]'))
        await page.eval(()=>document.querySelector('.update-notice').focus())
        await page.key('Enter')
        await waitFor(page,()=>document.activeElement.matches('.update-panel .icon-button'))
        assert.deepEqual(await visible('.update-panel [data-update-action]'),actions)
        for (const action of ['notes','defer','download']) await focusUpdate(page,action)
        await page.key('Enter')
        await waitFor(page,()=>document.querySelector('.update-panel progress')?.value===1000000)
        assert.deepEqual(await visible('.update-panel [data-update-action]'),pt?['Cancelar','Ocultar']:['Cancel','Hide'])
        await waitFor(page,()=>document.activeElement.matches('.update-panel .icon-button'))
        await focusUpdate(page,'cancel')
        await page.key('Enter')
        await waitFor(page,()=>document.querySelector('.update-panel [data-update-action=download]'))
        await page.key('Escape')
        await waitFor(page,()=>document.activeElement.matches('.update-notice'))
        await page.resize([1280,840])
        await settingsScreen(page,'updates')
        await t.test([locale,theme,...size].join(' '),child=>keyboardInstall(child,locale,theme,size))
      }
    }
    assert.equal((await page.updates()).downloads,themeIds.length*sizes.length)
  }
})

async function returnedUpdate(t,attempt) {
  const page = await downloadOffer(t)
  await page.updates({attempt})
  await waitFor(page,()=>document.querySelector('[data-update-action=install]:enabled'))
  await clickUpdate(page,'install')
  await t.waitFor(async()=>assert.deepEqual((await page.updates()).installs,['0.3.0']))
  await page.restart()
  await updateSettings(page)
  return page
}

test('APPLY-07 só versão e serviço confirmados removem o aviso e mostram sucesso em Configurações', async t => {
  const page = await returnedUpdate(t,{installed:'0.3.0',service:'matching',result:'success'})
  await waitFor(page,()=>document.querySelector('.update-success'))
  assert.match(await settingsText(page),/Mirai 0\.3\.0 atualizado com sucesso/)
  assert.equal(await page.eval(()=>!!document.querySelector('.update-notice, [data-update-action=retry], [data-update-action=install]')),false)
  const files=await readdir(join(page.dir,'electron','updates'))
  assert.equal(files.some(file=>file==='attempt.json' || file==='ready.json' || file.endsWith('.exe')),false)
})

test('RECOVER-02 recusa, falha, versão errada ou serviço incompatível mostram a causa sem sucesso', async t => {
  for (const [result,installed,service,reason] of [
    ['denied','0.2.0','matching',/negou a autorização/],
    ['failed','0.2.0','matching',/instalador não concluiu/],
    ['success','0.2.0','matching',/versão.*diferente/i],
    ['success','0.3.0','old',/serviço.*diferente/i],
    ['success','0.3.0','offline',/confirmar o serviço/],
  ]) {
    const page = await returnedUpdate(t,{installed,service,result})
    await waitFor(page,()=>document.querySelector('.settings-detail [data-update-action=retry]'))
    const text=await settingsText(page)
    assert.match(text,reason)
    assert.doesNotMatch(text,/atualizado com sucesso/)
    assert.equal(await page.eval(()=>!!document.querySelector('[data-update-action=install]')),false)
    if (result==='denied') {
      await clickCenter(page,'.settings-detail [data-update-action=retry]')
      await waitFor(page,()=>document.querySelector('.settings-detail [data-update-action=install]:enabled'))
      assert.equal((await page.updates()).downloads,0)
      assert.deepEqual((await page.updates()).installs,['0.3.0'])
    }
  }
})
