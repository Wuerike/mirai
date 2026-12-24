import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import test from 'node:test'
import {desktop,newTab,waitFor} from './harness.mjs'
import {expandProject,git,seedConflict,seedProjects} from './git-explorer.mjs'

export async function appearance(page) {
  await waitFor(page,()=>document.querySelector('.rail-settings'))
  await page.eval(()=>document.querySelector('.rail-settings').click())
  await page.eval(()=>document.querySelector('[data-settings-page="appearance"]').click())
}
const color=(page,key,value)=>page.eval((key,value)=>{
  const input=document.querySelector('[data-color="'+key+'"]')
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value)
  input.dispatchEvent(new Event('input',{bubbles:true}))
  input.dispatchEvent(new Event('change',{bubbles:true}))
},key,value)

const portugueseThemes=['Midori clara','Midori escura','Sumire clara','Sumire escura','Sakura clara','Sakura escura']
const englishThemes=['Midori Light','Midori Dark','Sumire Light','Sumire Dark','Sakura Light','Sakura Dark']
export const themeIds=['light','dark','sumire-light','sumire-dark','sakura-light','sakura-dark']
const themeOptions=page=>page.eval(()=>[...document.querySelectorAll('select[data-preference=theme] option')].map(o=>o.textContent))

export async function selectTheme(page,id){
  await waitFor(page,()=>document.querySelector('select[data-preference=theme]'))
  await page.eval(id=>{
    const select=document.querySelector('select[data-preference=theme]')
    select.value=id
    select.dispatchEvent(new Event('change',{bubbles:true}))
  },id)
  await waitFor(page,value=>document.documentElement.dataset.theme===value,id)
}

export async function switchTheme(page,id){
  await appearance(page)
  await selectTheme(page,id)
  await page.eval(()=>document.querySelector('.activity-rail button:is([title^="Atividades"], [title^="Activities"])').click())
}

const roseAccents={
  'sumire-light':'ab1761','sumire-dark':'ff86c8',
  'sakura-light':'b54c70','sakura-dark':'f39eba',
}
const rgb=hex=>hex.match(/../g).map(x=>parseInt(x,16))
const luminance=ink=>{
  const [r,g,b]=ink.map(channel=>{
    const n=channel/255
    return n<=.04045?n/12.92:((n+.055)/1.055)**2.4
  })
  return .2126*r+.7152*g+.0722*b
}
export const contrastRatio=(ink,paper)=>{
  const a=luminance(ink),b=luminance(paper)
  return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)
}
async function sampleColors(page,properties){
  return page.eval(properties=>{
    const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true})
    return Object.fromEntries(Object.entries(properties).map(([key,[selector,property]])=>{
      ctx.clearRect(0,0,1,1)
      ctx.fillStyle=getComputedStyle(document.querySelector(selector)).getPropertyValue(property)
      ctx.fillRect(0,0,1,1)
      return [key,[...ctx.getImageData(0,0,1,1).data].slice(0,3)]
    }))
  },properties)
}

test('PACK-101 As seis paletas distinguem cabeçalhos, atividade, sessão e compositor',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await page.eval(()=>document.querySelector('.composer-field textarea').focus())
  await page.type('Confira as notas da revisão.')
  const surfaces=new Set()
  for(const id of themeIds){
    await switchTheme(page,id)
    await waitFor(page,()=>document.querySelector('.composer-send:not(:disabled)'))
    const colors=await sampleColors(page,{
      canvas:['html','background-color'],ink:['html','color'],
      accent:['html','--accent'],navigation:['html','--navigation'],activitySurface:['html','--activity-surface'],
      heading:['.nav-heading','background-color'],tabs:['.workspace-tabs','background-color'],
      explorerHeading:['.explorer-heading','background-color'],explorer:['.explorer','background-color'],
      explorerTab:['.explorer-tab[aria-selected=true]','background-color'],
      explorerInk:['.explorer-tab[aria-selected=true]','color'],
      activity:['.nav-activity-row:has([aria-current=page])','background-color'],
      activityInk:['.nav-activity-link[aria-current=page]','color'],
      activityGroup:['.nav-activity[data-current]','background-color'],
      tab:['.workspace-tab [aria-selected=true]','color'],
      composer:['.chat-composer','background-color'],composerHint:['html','--faint'],
      active:['.session-row:has([aria-current=page]) .nav-session .icon','color'],
      selected:['.session-row:has([aria-current=page])','background-color'],
      selectedInk:['.session-row [aria-current=page]','color'],
      side:['.sidebar','background-color'],
      button:['.composer-send','background-color'],buttonInk:['.composer-send','color'],
    })
    const indicator=await page.eval(()=>getComputedStyle(document.querySelector('.activity-rail button[aria-current=page]')).boxShadow)
    assert.ok(indicator.includes('rgb('+colors.navigation.join(', ')+')'),id+' active indicator')
    assert.deepEqual(colors.active,colors.navigation,id+' sidebar icon')
    assert.deepEqual(colors.tab,colors.navigation,id+' selected tab')
    assert.deepEqual(colors.selectedInk,colors.navigation,id+' selected session')
    assert.deepEqual(colors.heading,colors.tabs,id+' shared header')
    assert.deepEqual(colors.heading,colors.explorerHeading,id+' explorer header')
    assert.deepEqual(colors.explorerTab,colors.explorer,id+' explorer tab surface')
    assert.deepEqual(colors.explorerInk,colors.navigation,id+' explorer tab label')
    assert.notDeepEqual(colors.heading,colors.side,id+' distinct header')
    assert.notDeepEqual(colors.explorer,colors.side,id+' explorer surface')
    assert.deepEqual(colors.activity,colors.navigation,id+' open activity')
    assert.ok(contrastRatio(colors.activityInk,colors.activity)>=4.5,id+' activity title')
    // CSS and canvas can round a color-mix channel to adjacent bytes.
    assert.ok(colors.activityGroup.every((v,i)=>Math.abs(v-colors.activitySurface[i])<=1),id+' activity sessions')
    assert.notDeepEqual(colors.activityGroup,colors.side,id+' group distinct from sidebar')
    assert.notDeepEqual(colors.composer,colors.canvas,id+' composer surface')
    assert.ok(contrastRatio(colors.composerHint,colors.composer)>=4.5,id+' composer hint')
    assert.ok(contrastRatio(colors.tab,colors.canvas)>=4.5,id+' tab title')
    assert.notDeepEqual(colors.active,colors.button,id+' navigation and actions')
    assert.deepEqual(colors.button,colors.accent,id+' send button')
    if(id in roseAccents)assert.deepEqual(colors.button,rgb(roseAccents[id]),id+' rose accent')
    assert.deepEqual(colors.selected,colors.side,id+' selected row')
    const light=id==='light'||id.endsWith('-light')
    assert.equal(luminance(colors.canvas)>.5,light,id+' surface')
    assert.equal(await page.eval(()=>getComputedStyle(document.documentElement).colorScheme),light?'light':'dark')
    assert.ok(contrastRatio(colors.ink,colors.canvas)>=4.5,id+' text')
    assert.ok(contrastRatio(colors.selectedInk,colors.selected)>=4.5,id+' selected row text')
    assert.ok(contrastRatio(colors.buttonInk,colors.button)>=4.5,id+' send arrow')
    surfaces.add(colors.canvas.join(','))
  }
  assert.equal(surfaces.size,themeIds.length)
})

test('PACK Editor, diff e terminal mantêm a luminosidade e o contraste nos seis temas',async t=>{
  const page=await desktop(t)
  const [{path}]=await seedProjects(page,['Api'],{'nota.js':'export const valor = 1;\n'})
  writeFileSync(join(path,'nota.js'),'export const valor = 2;\n')
  for(const id of themeIds){
    await switchTheme(page,id)
    await waitFor(page,()=>document.querySelector('[data-explorer-toggle]:enabled'))
    await page.eval(()=>document.querySelector('[data-explorer-toggle][aria-expanded=false]')?.click())
    await page.eval(()=>document.querySelector('[role=tab][title="Arquivos"]').click())
    await expandProject(page,'Api')
    await waitFor(page,()=>document.querySelector('.tree-row.git-M .tree-name'))
    await page.eval(()=>document.querySelector('.tree-row.git-M .tree-name').click())
    const editor='.code-editor .monaco-editor'
    const keyword=editor+' .view-line span[class^=mtk]'
    await waitFor(page,s=>document.querySelector(s)?.textContent.includes('export'),keyword)
      .catch(error=>{throw Error(id+' editor did not paint the JavaScript source',{cause:error})})
    const colors=await sampleColors(page,{
      canvas:['html','background-color'],editor:[editor+' .margin','background-color'],code:[keyword,'color'],
    })
    assert.deepEqual(colors.editor,colors.canvas,id+' editor surface')
    assert.ok(contrastRatio(colors.code,colors.editor)>=4.5,id+' editor syntax')
    await page.eval(()=>document.querySelector('[role=tab][title="Alterações"]').click())
    await waitFor(page,()=>document.querySelector('.change-file[title="nota.js"]'))
    await page.eval(()=>document.querySelector('.change-file[title="nota.js"]').click())
    await waitFor(page,()=>document.querySelector('.monaco-diff-editor .line-insert'))
    const diff=await page.eval(()=>['.line-insert','.line-delete'].map(selector=>
      getComputedStyle(document.querySelector('.monaco-diff-editor '+selector)).backgroundColor))
    assert.notEqual(diff[0],diff[1],id+' diff marks')
    assert.ok(diff.every(ink=>ink!=='rgba(0, 0, 0, 0)'),id+' visible diff marks')
    const title='Terminal · 1'
    if(id===themeIds[0])await newTab(page,'Novo terminal')
    else await page.eval(title=>[...document.querySelectorAll('.workspace-tab [role=tab]')].find(tab=>tab.textContent===title).click(),title)
    await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.trim())
    const terminal=await sampleColors(page,{
      bg:['.xterm-scrollable-element','background-color'],fg:['.xterm-rows','color'],
    })
    assert.equal(luminance(terminal.bg)>.5,id==='light'||id.endsWith('-light'),id+' terminal surface')
    assert.ok(contrastRatio(terminal.fg,terminal.bg)>=4.5,id+' terminal text')
  }
})

async function clickAtSelector(page,selector){
  const [x,y]=await page.eval(selector=>{
    const box=document.querySelector(selector).getBoundingClientRect()
    return [box.left+box.width/2,box.top+box.height/2]
  },selector)
  await page.clickAt(x,y)
}

async function prepareThemePreviews(page,directory){
  await mkdir(directory,{recursive:true})
  await page.resize([1254,627])
  await page.eval(()=>localStorage.setItem('mirai.sidebar.width','252'))
  const {Store}=await import('../../service/src/storage/database.ts')
  const store=new Store(join(page.dir,'mirai.sqlite'),page.scope.environmentId)
  try{
    for(const {target} of store.events(0).filter(event=>event.kind==='session.opened')){
      const at=Date.now()
      store.append({target,operationId:crypto.randomUUID()},'chat.message',{role:'user',text:'Organize as notas da pesquisa.',at})
      store.append({target,operationId:crypto.randomUUID()},'chat.item',{
        kind:'text',itemId:crypto.randomUUID(),text:'Salvei o resumo em Rascunhos.',streaming:false,at,
      })
    }
  }finally{store.close()}
  await page.reload()
}

test('PACK-086 Os seis temas mantêm a aba ativa integrada ao painel',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  for(const n of [2,3]){
    await newTab(page,'Nova sessão')
    await waitFor(page,n=>document.querySelector('.workspace-tab [aria-selected=true]')?.textContent==='Sessão '+n,n)
  }
  const previews=process.env.MIRAI_PACK_THEME_PREVIEWS
  if(previews)await prepareThemePreviews(page,previews)
  for(const [index,id] of themeIds.entries()){
    await switchTheme(page,id)
    const title='Sessão '+(previews ? 1 : index%2+1)
    const selector='.workspace-tab [role=tab][title="'+title+'"]'
    await waitFor(page,sel=>document.querySelector(sel),selector)
    await clickAtSelector(page,selector)
    await waitFor(page,sel=>document.querySelector(sel)?.getAttribute('aria-selected')==='true',selector)
    const state=await page.eval(()=>{
      const strip=document.querySelector('.workspace-tabs')
      const tab=strip.querySelector('.workspace-tab[data-selected=true]')
      const icon=tab.querySelector('[role=tab] .icon')
      const inactive=strip.querySelector('.workspace-tab + .workspace-tab[data-selected=false]')
      const skin=getComputedStyle(tab)
      const separator=getComputedStyle(inactive,'::before')
      const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true})
      const paint=color=>{
        ctx.clearRect(0,0,1,1)
        ctx.fillStyle=color
        ctx.fillRect(0,0,1,1)
        return [...ctx.getImageData(0,0,1,1).data].join(',')
      }
      return {
        attached:tab.getBoundingClientRect().bottom===strip.getBoundingClientRect().bottom,
        fill:skin.backgroundColor,canvas:getComputedStyle(document.documentElement).backgroundColor,
        stripe:skin.boxShadow,border:paint(skin.borderTopColor),
        icon:icon&&paint(getComputedStyle(icon).color),navigation:paint(getComputedStyle(document.documentElement).getPropertyValue('--navigation')),
        shoulders:['::before','::after'].map(side=>getComputedStyle(tab,side).backgroundImage),
        separator:[separator.content,separator.width,paint(separator.backgroundColor)],
      }
    })
    assert.ok(state.attached,id)
    assert.equal(state.fill,state.canvas,id)
    assert.equal(state.icon,state.navigation,id)
    assert.equal(state.stripe,'none',id)
    assert.notEqual(state.border,state.navigation,id+' neutral top border')
    assert.ok(state.shoulders.every(shoulder=>shoulder.startsWith('radial-gradient(')),id)
    assert.equal(state.separator[0],'""',id)
    assert.equal(state.separator[1],'1px',id)
    assert.notEqual(state.separator[2],'0,0,0,0',id)
    assert.notEqual(state.separator[2],state.navigation,id+' subtle separator')
    if(previews){
      await waitFor(page,()=>document.querySelector('.assistant-author')&&document.querySelector('.chat-composer textarea'))
      await page.eval(()=>document.querySelector('.chat-composer textarea').focus())
      await page.type('Confira o resumo em Rascunhos.')
      await page.eval(()=>document.querySelector('.chat-composer textarea').blur())
      await waitFor(page,()=>document.querySelector('.composer-send:not(:disabled)')&&!document.querySelector('.nav-swap').getAnimations().length)
      const path=resolve(previews,id+'.png')
      await page.capture(path)
      const png=await readFile(path)
      assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1254,627])
      await page.eval(()=>document.querySelector('.chat-composer textarea').focus())
      await page.selectAll()
      await page.chord('Backspace')
    }
  }
})

test('PACK Aba de arquivo distingue edição pendente e mantém a confirmação ao fechar',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await newTab(page,'Novo arquivo')
  await waitFor(page,()=>document.querySelector('.file-view .view-lines'))
  await clickAtSelector(page,'.file-view .view-lines')
  await page.type('Edição pendente da aba')
  const dirty='.workspace-tab[data-selected=true][data-dirty]'
  await waitFor(page,s=>document.querySelector(s),dirty)
  assert.ok(await page.eval(s=>{
    const marker=document.querySelector(s+' .tab-dirty')
    return marker.getClientRects().length>0&&getComputedStyle(marker).borderRadius==='50%'
  },dirty))
  await clickAtSelector(page,dirty+' .tab-close')
  await waitFor(page,()=>document.querySelector('dialog[open] .dialog-actions .danger'))
  await page.key('Escape')
  await waitFor(page,()=>!document.querySelector('dialog[open]'))
  assert.ok(await page.eval(()=>document.querySelector('.file-view .view-lines').textContent.replace(/\s/g,' ').includes('Edição pendente da aba')))
  await clickAtSelector(page,dirty+' .tab-close')
  await waitFor(page,()=>document.querySelector('dialog[open] .dialog-actions .danger'))
  await clickAtSelector(page,'dialog[open] .dialog-actions .danger')
  await waitFor(page,s=>!document.querySelector(s)&&!document.querySelector('dialog[open]'),dirty)
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.workspace-tab [role=tab]')].map(tab=>tab.textContent)),['Sessão 1'])
})

const chatField='.composer-field textarea'
const plainLine='Conferir com calma.'
const mentionDraft=plainLine+'\nLer @relatorio.md '
async function composerWithMention(t){
  const page=await desktop(t)
  await waitFor(page,s=>document.querySelector(s),chatField)
  const {path}=await page.eval(target=>window.mirai.command({version:1,action:'files.list',target,payload:{},operationId:crypto.randomUUID()}),page.scope)
  await mkdir(join(path,'revisao'))
  await writeFile(join(path,'revisao','relatorio.md'),'Conteúdo de teste\n')
  await clickAtSelector(page,chatField)
  await page.type(plainLine+'\nLer @relat')
  await waitFor(page,()=>document.querySelector('.composer-menu [role=option]')?.title.endsWith('revisao/relatorio.md'))
  await page.key('Enter')
  await waitFor(page,(s,draft)=>document.querySelector(s)?.value===draft,chatField,mentionDraft)
  return page
}

function selectionGeometry(page){
  return page.eval(()=>{
    const marks=document.querySelector('.composer-marks')
    const range=new Range()
    range.setStart(marks.firstChild,0)
    range.setEnd(marks.firstChild,8)
    const word=range.getBoundingClientRect()
    range.selectNodeContents(marks.querySelector('mark'))
    const mention=range.getBoundingClientRect()
    const clip=box=>({x:Math.ceil(box.left),y:Math.ceil(box.top),
      width:Math.floor(box.right)-Math.ceil(box.left),height:Math.floor(box.bottom)-Math.ceil(box.top)})
    const firstY=(word.top+word.bottom)/2
    return {word:clip(word),mention:clip(mention),first:{x:word.left+.25,y:firstY},
      double:{x:word.left+word.width/2,y:firstY},last:{x:mention.right+16,y:(mention.top+mention.bottom)/2}}
  })
}

async function assertSelection(page,start,end){
  assert.deepEqual(await page.eval(s=>{
    const field=document.querySelector(s)
    return [document.activeElement===field,field.selectionStart,field.selectionEnd]
  },chatField),[true,start,end])
}

async function assertPaintedSelection(page,rect,colors,label){
  // The compositor can still return the previous frame after the DOM selection changes.
  const matches=(r,g,b,color)=>[r,g,b].every((channel,index)=>Math.abs(channel-color[index])<=9)
  let highlighted,ink,pixels
  for(let frame=0;frame<6;frame++){
    await page.eval(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve())))
    pixels=Buffer.from(await page.pixels(rect),'base64')
    highlighted=0
    ink=0
    for(let index=0;index<pixels.length;index+=4){
      const [b,g,r]=pixels.subarray(index,index+3)
      if(matches(r,g,b,colors.highlight))highlighted++
      if(matches(r,g,b,colors.ink))ink++
    }
    if(highlighted>pixels.length/20 && ink>5)break
  }
  assert.ok(highlighted>pixels.length/20,label+' highlight pixels '+highlighted)
  assert.ok(ink>5,label+' glyph pixels '+ink)
  assert.ok(contrastRatio(colors.ink,colors.highlight)>=4.5,label+' text contrast')
}

test('PACK-076 Seleção legível por mouse e teclado nos seis temas',async t=>{
  const page=await composerWithMention(t)
  for(const id of themeIds){
    await switchTheme(page,id)
    await waitFor(page,()=>document.querySelector('.composer-marks mark')?.textContent==='@relatorio.md')
    const {word,mention,first,double,last}=await selectionGeometry(page)
    const colors=await sampleColors(page,{highlight:['html','--selection'],ink:['html','--text']})
    await page.clickAt(first.x,first.y)
    await page.chord('Shift+End')
    await assertSelection(page,0,plainLine.length)
    await assertPaintedSelection(page,word,colors,id+' keyboard plain')
    await page.clickAt(double.x,double.y,2)
    await assertSelection(page,0,process.platform==='win32'?9:8)
    await assertPaintedSelection(page,word,colors,id+' mouse plain')
    await page.selectAll()
    await assertSelection(page,0,mentionDraft.length)
    await assertPaintedSelection(page,mention,colors,id+' keyboard mention')
    await page.clickAt(last.x,last.y)
    await assertSelection(page,mentionDraft.length,mentionDraft.length)
    await page.drag(first,last)
    await assertSelection(page,0,mentionDraft.length)
    await assertPaintedSelection(page,mention,colors,id+' mouse mention')
  }
})

test('PACK-077 Cópia de seleção com menção não duplica texto',async t=>{
  const page=await composerWithMention(t)
  await page.eval(async()=>{
    await document.fonts.ready
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
  })
  const {first,last}=await selectionGeometry(page)
  await page.drag(first,last)
  await assertSelection(page,0,mentionDraft.length)
  await page.chord('Mod+c')
  await page.eval(()=>new Promise(resolve=>requestAnimationFrame(resolve)))
  assert.equal((await page.clipboardText()).replace(/\r\n/g,'\n'),mentionDraft)
  await page.clickAt(last.x,last.y)
  await page.chord('Home')
  await page.chord('Shift+End')
  await assertSelection(page,plainLine.length+1,mentionDraft.length)
  await page.chord('Mod+c')
  await page.eval(()=>new Promise(resolve=>requestAnimationFrame(resolve)))
  assert.equal(await page.clipboardText(),'Ler @relatorio.md ')
})

test('Aparência mantém Seti mesmo se o arquivo de preferências tentar ocultar os ícones',async t=>{
  const page=await desktop(t)
  await waitFor(page,()=>document.querySelector('.rail-settings'))
  await writeFile(join(page.dir,'electron','settings.json'),JSON.stringify({'workbench.iconTheme':null,'workbench.colorTheme':'light'}))
  await waitFor(page,()=>document.documentElement.dataset.theme==='light')
  await seedProjects(page,['Api'])
  await waitFor(page,()=>document.querySelector('[data-explorer-toggle]:enabled'))
  await page.eval(()=>document.querySelector('[data-explorer-toggle][aria-expanded=false]')?.click())
  await page.eval(()=>document.querySelector('[role=tab][title="Arquivos"]').click())
  await expandProject(page,'Api')
  await waitFor(page,()=>document.querySelector('.tree-row .tree-name'))
  assert.ok(await page.eval(()=>{
    const icon=document.querySelector('.tree-row .file-theme-icon')
    return icon?.getClientRects().length&&getComputedStyle(icon).fontFamily==='MiraiFileIcons'
  }))
})

test('PACK-084 Aparência agrupa os temas por família, com a versão clara antes da escura',async t=>{
  const page=await desktop(t)
  await appearance(page)
  assert.deepEqual(await themeOptions(page),portugueseThemes)
  await page.eval(()=>document.querySelector('[data-preference=locale]').focus())
  await page.chord('Home')
  await waitFor(page,()=>document.documentElement.lang==='en')
  assert.deepEqual(await themeOptions(page),englishThemes)
})

test('PACK-085 As seis escolhas persistem no reinício',async t=>{
  const page=await desktop(t)
  for(const id of themeIds){
    await appearance(page)
    await selectTheme(page,id)
    await page.restart()
    await waitFor(page,value=>document.documentElement.dataset.theme===value,id)
    await appearance(page)
    assert.equal(await page.eval(()=>document.querySelector('select[data-preference=theme] option:checked').textContent),portugueseThemes[themeIds.indexOf(id)])
    await page.eval(()=>document.querySelector('.rail-settings').click())
  }
})

test('THEME-01 aparência oferece os seis temas especificados',async t=>{
  const page=await desktop(t,'scripted',{locale:null})
  await appearance(page)
  assert.deepEqual(await themeOptions(page),englishThemes)
  const backgrounds=[]
  for(const preset of themeIds){
    await selectTheme(page,preset)
    backgrounds.push(await page.eval(()=>getComputedStyle(document.documentElement).backgroundColor))
  }
  assert.equal(new Set(backgrounds).size,themeIds.length)
})

test('THEME-02 tema e ajustes persistem na interface editor diff e terminal',async t=>{
  const page=await desktop(t)
  const [{path}]=await seedProjects(page,['Api'],{'nota.txt':'linha original\n','velho.txt':'arquivo para renomear\n','conflito.txt':'base\n'})
  seedConflict(path,'conflito.txt')
  writeFileSync(join(path,'nota.txt'),'linha modificada\n')
  git(path,'mv','velho.txt','renomeado.txt')
  writeFileSync(join(path,'novo.txt'),'novo\n')
  await appearance(page)
  await selectTheme(page,'light')
  for(const [slot,value] of Object.entries({background:'#182c43',text:'#f1f4ff',accent:'#fedcba',modified:'#de43a9',added:'#23c456',deleted:'#dc2345',renamed:'#d3bdec',untracked:'#93dae2',conflict:'#efb474'}))
    await color(page,slot,value)
  await page.restart()
  await waitFor(page,()=>document.querySelector('.rail-settings'))
  assert.deepEqual(await page.eval(()=>[document.documentElement.dataset.theme,getComputedStyle(document.documentElement).backgroundColor,
    getComputedStyle(document.documentElement).color]),['light','rgb(24, 44, 67)','rgb(241, 244, 255)'])
  await page.eval(()=>document.querySelector('[data-explorer-toggle][aria-expanded=false]')?.click())
  const decorations={
    'nota.txt':['M','rgb(222, 67, 169)'],'renomeado.txt':['R','rgb(211, 189, 236)'],
    'novo.txt':['U','rgb(147, 218, 226)'],'conflito.txt':['C','rgb(239, 180, 116)'],
  }
  async function checkDecorations(row,marker){
    await waitFor(page,(row,marker)=>document.querySelectorAll(row+' '+marker).length>=4,row,marker)
    const entries=await page.eval((row,marker)=>Object.fromEntries([...document.querySelectorAll(row)].filter(el=>el.querySelector(marker)).map(el=>{
      const name=el.querySelector('.tree-name'),badge=el.querySelector(marker)
      return [name.textContent,[badge.textContent,getComputedStyle(name).color,getComputedStyle(badge).color]]
    })),row,marker)
    for(const [name,[letter,color]] of Object.entries(decorations))assert.deepEqual(entries[name],[letter,color,color],row+' '+name)
  }
  await expandProject(page,'Api')
  await checkDecorations('.tree-row','.tree-git')
  await page.eval(()=>document.querySelector('.tree-row.git-M .tree-name').click())
  await waitFor(page,()=>document.querySelector('.code-editor .monaco-editor .margin'))
  assert.equal(await page.eval(()=>getComputedStyle(document.querySelector('.code-editor .monaco-editor .margin')).backgroundColor),'rgb(24, 44, 67)')
  await page.eval(()=>document.querySelector('[role=tab][title="Alterações"]').click())
  await checkDecorations('.change-row','.change-letter')
  await page.eval(()=>document.querySelector('.changes-commit :is(input,textarea)').focus())
  await page.type('Verificar destaque')
  await waitFor(page,()=>document.querySelector('.changes-commit button.primary:not(:disabled)')?.getClientRects().length)
  assert.equal(await page.eval(()=>getComputedStyle(document.querySelector('.changes-commit button.primary')).backgroundColor),'rgb(254, 220, 186)')
  await page.eval(()=>document.querySelector('.change-file[title="nota.txt"]').click())
  await waitFor(page,()=>document.querySelector('.monaco-diff-editor .line-insert'))
  const inks=await page.eval(()=>['.line-insert','.line-delete'].map(selector=>getComputedStyle(document.querySelector('.monaco-diff-editor '+selector)).backgroundColor))
  assert.match(inks[0],/35, 196, 86/)
  assert.match(inks[1],/220, 35, 69/)
  await page.eval(()=>document.querySelector('[aria-label="Nova aba"]').click())
  await page.eval(()=>[...document.querySelectorAll('.new-tab-menu [role=menuitem]')].find(el=>el.textContent==='Novo terminal').click())
  await waitFor(page,()=>document.querySelector('.xterm-rows')?.textContent.trim())
  assert.equal(await page.eval(()=>getComputedStyle(document.querySelector('.xterm-scrollable-element')).backgroundColor),'rgb(24, 44, 67)')
})

test('THEME-03 estados do Git e textos secundários continuam legíveis nas seis paletas',async t=>{
  const page=await desktop(t)
  await appearance(page)
  const gitColors=['git-modified','added','removed','git-renamed','git-untracked','git-conflict']
  const inks=[...gitColors,'faint','accent-ink','navigation']
  const surfaces=['side','explorer-bg','hover','selected']
  const tokens=Object.fromEntries([...inks,...surfaces,'accent'].map(name=>[name,['html','--'+name]]))
  for(const id of themeIds){
    await selectTheme(page,id)
    const colors=await sampleColors(page,tokens)
    assert.notDeepEqual(colors.accent,colors.navigation,id+' actions and navigation')
    assert.equal(new Set(gitColors.map(name=>colors[name].join(','))).size,gitColors.length,id+' Git')
    for(const surface of surfaces){
      for(const ink of inks){
        const ratio=contrastRatio(colors[ink],colors[surface])
        assert.ok(ratio>=4.5,`${id} ${ink} / ${surface}: ${ratio.toFixed(2)}`)
      }
    }
  }
})

test('THEME-04 navegação e seleção podem ser alteradas e restauradas sem mudar ações e foco',async t=>{
  const page=await desktop(t)
  await appearance(page)
  const properties={
    accent:['html','--accent'],navigation:['html','--navigation'],
    selected:['html','--selected'],selection:['html','--selection'],
  }
  const initial=await sampleColors(page,properties)
  await color(page,'accent','#ffdb90')
  await waitFor(page,()=>document.querySelector('[data-restore="mirai.colors.accent"]'))
  assert.deepEqual(await sampleColors(page,properties),{...initial,accent:rgb('ffdb90')})
  await color(page,'navigation','#dfaaff')
  await waitFor(page,()=>document.querySelector('[data-restore="mirai.colors.navigation"]'))
  await page.restart()
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await page.eval(()=>document.querySelector('.composer-field textarea').focus())
  await page.type('Revisar')
  const colors=await sampleColors(page,{
    ...properties,focus:['.chat-composer','outline-color'],action:['.composer-send','background-color'],
    tab:['.workspace-tab[data-selected=true] [role=tab] .icon','color'],
    header:['.nav-activity[data-current] .nav-activity-row','background-color'],
  })
  assert.deepEqual(colors.focus,rgb('ffdb90'))
  assert.deepEqual(colors.action,colors.focus)
  assert.deepEqual(colors.tab,rgb('dfaaff'))
  assert.deepEqual(colors.header,colors.navigation)
  assert.notDeepEqual(colors.selected,initial.selected)
  assert.notDeepEqual(colors.selection,initial.selection)
  await appearance(page)
  await page.eval(()=>document.querySelector('[data-restore="mirai.colors.navigation"]').click())
  await waitFor(page,()=>!document.querySelector('[data-restore="mirai.colors.navigation"]'))
  assert.deepEqual(await sampleColors(page,properties),{...initial,accent:rgb('ffdb90')})
})
