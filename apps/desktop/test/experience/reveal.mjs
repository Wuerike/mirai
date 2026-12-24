import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import test from 'node:test'
import { desktop, waitFor } from '../harness.mjs'
import { activityWithSessions, clickCenter, clickDraftEntry, draftsTree, packCapture, packCommand, resizeView, showDrafts, waitDraftEntries } from './shared.mjs'

const archiveName='backlog-listagem-sessoes.zip'
// A ZIP containing a deflated README.txt.
const archiveBytes=Buffer.from('UEsDBBQAAAAIAAAAj12OshieIAAAACAAAAAKAAAAUkVBRE1FLnR4dHMsKizNLMtXSMlXSM0rTswEslIVghKLk0vzMvKL9bgAUEsBAhQDFAAAAAgAAACPXY6yGJ4gAAAAIAAAAAoAAAAAAAAAAAAAAIABAAAAAFJFQURNRS50eHRQSwUGAAAAAAEAAQA4AAAASAAAAAAA','base64')
const archiveSize=[1694,539]
const archiveSiblings={
  'catalogo.csv':'sessao,tema\nensaio,exportação\n',
  'notas.md':'# Notas da atividade\n',
  'roteiro.md':'# Roteiro de conferência\n',
  'sumario.txt':'Resumo das conversas exportadas.\n',
}

async function openPackZip(page,{folder='',tree=draftsTree,siblings={}}={}) {
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await resizeView(page,...archiveSize)
  const {path:root}=await packCommand(page,'files.list',page.scope)
  const directory=join(root,folder)
  if(folder)await mkdir(directory)
  await Promise.all(Object.entries({[archiveName]:archiveBytes,...siblings}).map(([name,content])=>writeFile(join(directory,name),content)))
  await showDrafts(page,tree)
  if(folder)await clickDraftEntry(page,folder,tree)
  await clickDraftEntry(page,archiveName,tree)
  return directory
}

test('PACK-047 ZIP sem prévia mostra aviso central no idioma',async t=>{
  const languages=[
    ['pt-BR',draftsTree,'Prévia indisponível para este formato de arquivo.','Revelar no gerenciador de arquivos'],
    ['en','[role="tree"][aria-label="Activity drafts"]','Preview unavailable for this file format.','Reveal in file manager'],
  ]
  for(const [locale,tree,notice,reveal] of languages) {
    const page=locale==='pt-BR' ? await activityWithSessions(t,2) : await desktop(t,'scripted',{locale})
    await openPackZip(page,{tree,siblings:locale==='pt-BR' ? archiveSiblings : {}})
    await waitFor(page,notice=>document.querySelector('.file-no-preview [role=status]')?.textContent===notice,notice)
    const result=await page.eval(()=>{
      const body=document.querySelector('.file-body'),frame=body.getBoundingClientRect()
      const label=body.querySelector('.file-no-preview [role=status]')
      const button=body.querySelector('.file-no-preview button')
      const textBox=label.getBoundingClientRect(),buttonBox=button.getBoundingClientRect()
      return {locale:document.documentElement.lang,notice:label.textContent,button:button.textContent,
        all:body.textContent,dx:Math.abs((textBox.left+textBox.right-frame.left-frame.right)/2),
        dy:Math.abs((textBox.top+buttonBox.bottom-frame.top-frame.bottom)/2)}
    })
    assert.equal(result.locale,locale)
    assert.equal(result.notice,notice)
    assert.equal(result.button,reveal)
    assert.doesNotMatch(result.all,/utf-8|encoded data/i)
    assert.ok(result.dx<=2 && result.dy<=2,JSON.stringify(result))
    if(locale==='pt-BR'){
      await page.eval(()=>document.querySelector('.sidebar-resizer').focus())
      await page.chord('Home')
      await page.eval(()=>document.activeElement.blur())
      await waitDraftEntries(page,Object.keys(archiveSiblings))
      assert.deepEqual(await page.eval(tree=>[...document.querySelectorAll(tree+' [role=treeitem]')].map(row=>
        [row.querySelector('.tree-name')?.textContent,row.getAttribute('aria-level'),row.getAttribute('aria-selected')]),tree),
      [[archiveName,'1','true'],...Object.keys(archiveSiblings).map(name=>[name,'1','false'])])
      await packCapture(page,'zip',archiveSize)
    }
  }
})

test('PACK-050 Revelar no aviso usa a pasta do arquivo',async t=>{
  const page=await desktop(t,'reveal-files')
  const directory=await openPackZip(page,{folder:'pacotes'})
  await waitFor(page,()=>document.querySelector('.file-no-preview button')?.textContent==='Revelar no gerenciador de arquivos')
  await page.fileRequests('start')
  await clickCenter(page,'.file-no-preview button')
  await t.waitFor(async()=>{
    const trace=await readFile(join(page.dir,'revealed-folders.jsonl'),'utf8')
    assert.deepEqual(trace.trim().split('\n').map(line=>JSON.parse(line)),[directory])
  },{timeout:8000})
  const reveal=(await page.fileRequests()).filter(request=>request.action==='files.reveal')
  assert.deepEqual(reveal.map(request=>[request.payload.path,request.target]),[['pacotes/'+archiveName,page.scope]])
})

const revealLabel='Revelar no gerenciador de arquivos'
const revealActivityTitle='Levantamento de issues PCA'
const revealFolderName='issues'
const revealFiles=['01-usuario.md','02-codigo.md','03-motivo.md','04-produto.md','05-operacao.md',
  '06-contas.md','07-data.md','08-estorno.md','09-loja.md']
const revealFileName=revealFiles[0]

async function prepareRevealDrafts(page,size,tree=draftsTree,visual=false) {
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await packCommand(page,'workspace.rename',page.scope,{title:revealActivityTitle})
  const {path:root}=await packCommand(page,'files.list',page.scope)
  const folder=join(root,revealFolderName)
  await mkdir(folder)
  for(const name of revealFiles)await writeFile(join(folder,name),`# ${name}\n\nExemplo sintético da atividade de teste.\n`)
  if(visual && process.env.MIRAI_PACK_NATIVE_FRAME==='1'){
    await page.resize(size)
    const content=JSON.parse(runLinuxWindow(process.env.MIRAI_PACK_LINUX_SCRIPT,'fit',String(await page.x11WindowId()),...size.map(String)))
    await waitFor(page,(width,height)=>innerWidth===width && innerHeight===height,...content)
  }
  else await resizeView(page,...size)
  // At narrow widths the pinned explorer becomes a drawer after the renderer resizes.
  if(size[0]<=700){
    await waitFor(page,()=>document.querySelector('.shell[data-explorer-collapsed]') &&
      document.querySelector('[data-explorer-toggle][aria-expanded=false]'))
    await page.eval(()=>document.querySelector('[data-explorer-toggle]').focus())
    await page.key('Enter')
    await waitFor(page,()=>document.activeElement.matches('#workspace-explorer .explorer-tab[aria-selected=true]'))
  }
  await showDrafts(page,tree)
  await waitFor(page,title=>document.querySelector('.nav-activity-link[aria-current=page] .nav-activity-title')?.firstChild?.textContent===title,revealActivityTitle)
  if(visual)assert.equal(await page.eval(()=>devicePixelRatio),1)
  if(visual && size[0]>=700){
    // Set up the reported explorer view with no content tab selected.
    await page.eval(()=>document.querySelector('.tab-close').click())
    await waitFor(page,()=>!document.querySelector('.workspace-tab') && document.querySelector('.explorer-tabs')?.checkVisibility())
  }
  return folder
}

async function openRevealMenu(page,name,tree=draftsTree,label=revealLabel){
  await waitFor(page,(tree,name)=>[...document.querySelectorAll(tree+' .tree-name')].some(row=>row.textContent===name),tree,name)
  const [x,y]=await page.eval((tree,name)=>{
    const entry=[...document.querySelectorAll(tree+' .tree-name')].find(row=>row.textContent===name)
    const box=entry.getBoundingClientRect()
    return [box.left+Math.min(box.width/2,32),box.top+box.height/2]
  },tree,name)
  await page.clickAt(x,y,1,'right')
  await waitFor(page,(tree,name)=>[...document.querySelectorAll(tree+' [aria-selected=true] .tree-name')]
    .some(row=>row.textContent===name),tree,name)
  await waitFor(page,label=>[...document.querySelectorAll('.context-menu:popover-open button')].some(button=>button.textContent===label),label)
  const point=await page.eval(label=>{
    const button=[...document.querySelectorAll('.context-menu:popover-open button')].find(item=>item.textContent===label)
    const box=button.getBoundingClientRect()
    return [box.left+box.width/2,box.top+box.height/2]
  },label)
  await page.moveAt(...point)
  return point
}

const runLinuxWindow=(script,...args)=>execFileSync('/usr/bin/python3',[script,...args],{encoding:'utf8'})
function captureLinuxFolder(t,script,folder,destination,source){
  const result=runLinuxWindow(script,'native',folder,destination,...revealFiles)
  t.diagnostic(`${source} ${result.trim()}`)
}

function closeLinuxManager(script,next='native') {
  execFileSync('gapplication',['action','org.gnome.Nautilus','quit'],{stdio:'ignore'})
  runLinuxWindow(script,'closed',revealFolderName,next)
}

async function waitLinuxReveal(t,page,folder,count=1){
  await t.waitFor(async()=>{
    const log=await readFile(join(page.dir,'gio.log'),'utf8')
    const expected=[folder,process.env.DISPLAY??'',process.env.DBUS_SESSION_BUS_ADDRESS??'',process.env.GTK_THEME??''].join('\t')
    assert.deepEqual(log.split('\n').filter(Boolean),Array(count).fill(expected))
  },{timeout:8000})
}

test('PACK-106 Revelar no menu abre a pasta selecionada ou a pasta do arquivo',async t=>{
  const linux=process.platform==='linux'
  const liveScript=linux ? process.env.MIRAI_PACK_LINUX_SCRIPT : undefined
  const linuxReveal=linux ? liveScript ? 'native' : 'probe' : undefined
  const page=await desktop(t,linux ? 'scripted' : 'reveal-files',{linuxReveal,visible:!!liveScript})
  const size=process.env.MIRAI_PACK_CAPTURES ? [540,594] : [700,480]
  const folder=await prepareRevealDrafts(page,size,draftsTree,!!liveScript)
  await page.fileRequests('start')
  for(const [index,name] of [revealFolderName,revealFileName].entries()){
    if(index)await clickDraftEntry(page,revealFolderName)
    const point=await openRevealMenu(page,name)
    if(!index){
      const directory=process.env.MIRAI_PACK_CAPTURES
      if(liveScript && directory){
        await mkdir(directory,{recursive:true})
        const capture=resolve(directory,'revelar.running.png')
        runLinuxWindow(liveScript,'mirai',String(await page.x11WindowId()),...size.map(String),capture)
        const png=await readFile(capture)
        assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],size)
      }else await packCapture(page,'revelar',size)
    }
    await page.clickAt(...point)
    if(liveScript){
      captureLinuxFolder(t,liveScript,folder,join(dirname(liveScript),index ? 'linux.file-parent.png' : 'linux.folder.png'),
        index ? `Arquivo ${name} → pasta pai` : `Pasta ${name} → pasta`)
      closeLinuxManager(liveScript)
    }else if(linux)await waitLinuxReveal(t,page,folder,index+1)
    else await t.waitFor(async()=>{
      const log=await readFile(join(page.dir,'revealed-folders.jsonl'),'utf8')
      assert.deepEqual(log.trim().split('\n').map(line=>JSON.parse(line)),Array(index+1).fill(folder))
    },{timeout:8000})
    await waitFor(page,()=>!document.querySelector('.context-menu:popover-open'))
  }
  const reveal=(await page.fileRequests()).filter(request=>request.action==='files.reveal')
  assert.deepEqual(reveal.map(request=>[request.payload.path,request.target]),[
    [revealFolderName,page.scope],[revealFolderName+'/'+revealFileName,page.scope],
  ])
})

if(process.platform==='linux')test('PACK-107 Linux revela na sessão gráfica atual',async t=>{
  const script=process.env.MIRAI_PACK_LINUX_SCRIPT
  const page=await desktop(t,'scripted',{linuxReveal:script ? 'native' : 'probe',visible:!!script})
  const size=[1262,812]
  const folder=await prepareRevealDrafts(page,size,draftsTree,!!script)
  const direct=script && join(dirname(script),'linux.direct.png')
  const fromMirai=script && join(dirname(script),'linux.from-mirai.png')
  if(script){
    assert.match(execFileSync('gio',['mime','inode/directory'],{encoding:'utf8'}),/^.+: org\.gnome\.Nautilus\.desktop$/m)
    execFileSync('xdg-open',[folder])
    captureLinuxFolder(t,script,folder,direct,'Abertura direta')
    closeLinuxManager(script)
  }
  const point=await openRevealMenu(page,revealFolderName)
  await page.clickAt(...point)
  await waitFor(page,()=>!document.querySelector('.context-menu:popover-open'))
  if(script){
    captureLinuxFolder(t,script,folder,fromMirai,'Abertura pelo Mirai')
    closeLinuxManager(script,'scene')
    const scenePoint=await openRevealMenu(page,revealFolderName)
    await page.clickAt(...scenePoint)
    await waitFor(page,()=>!document.querySelector('.context-menu:popover-open'))
    runLinuxWindow(script,'observe',folder,...revealFiles)
    await openRevealMenu(page,revealFolderName)
    await page.eval(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
    const directory=process.env.MIRAI_PACK_CAPTURES
    assert.ok(directory,'MIRAI_PACK_CAPTURES é necessário para a captura nativa')
    await mkdir(directory,{recursive:true})
    const scene=resolve(directory,'linux.running.png')
    t.diagnostic(runLinuxWindow(script,'scene',String(await page.x11WindowId()),folder,scene,...revealFiles).trim())
    const png=await readFile(scene)
    assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],size)
    closeLinuxManager(script)
    t.diagnostic(runLinuxWindow(script,'compare',direct,fromMirai).trim())
  }else await waitLinuxReveal(t,page,folder)
  assert.equal(await page.eval(()=>document.querySelector('.nav-activity-link[aria-current=page] .nav-activity-title').firstChild.textContent),revealActivityTitle)
})

test('PACK-118 Erro ao revelar mantém atividade e usa tradução',async t=>{
  const linux=process.platform==='linux'
  for(const [locale,tree,label,message] of [
    ['pt-BR',draftsTree,revealLabel,linux ? 'O gerenciador de arquivos não está disponível (gio)' : 'Não foi possível abrir o gerenciador de arquivos: ensaio'],
    ['en','[role="tree"][aria-label="Activity drafts"]','Reveal in file manager',linux ? 'File manager unavailable (gio)' : 'Could not open the file manager: ensaio'],
  ]){
    const page=await desktop(t,linux ? 'scripted' : 'reveal-error',{locale,linuxReveal:linux ? 'missing' : undefined})
    await prepareRevealDrafts(page,locale==='pt-BR' ? [700,480] : [1280,840],tree)
    const selected=()=>page.eval(()=>document.querySelector('.workspace-tab[data-selected=true] [role=tab]').textContent)
    const original=await selected()
    const point=await openRevealMenu(page,revealFolderName,tree,label)
    await page.clickAt(...point)
    await waitFor(page,message=>document.querySelector('.explorer-notice[role=alert] > span')?.textContent===message,message)
    assert.equal(await selected(),original)
    assert.equal(await page.eval(()=>document.querySelector('.nav-activity-link[aria-current=page] .nav-activity-title').firstChild.textContent),revealActivityTitle)
    await clickDraftEntry(page,revealFolderName,tree)
    await waitFor(page,(tree,name)=>[...document.querySelectorAll(tree+' .tree-name')].some(item=>item.textContent===name),tree,revealFileName)
  }
})

test('ACCESS-05 recusa do sistema indica caminho causa e permite revalidar',async t=>{
  const page=await desktop(t)
  const path=join(page.dir,'activities','desktop-test')
  await waitFor(page,()=>document.querySelector('[data-activity-manage]'))
  const {rename,rm}=await import('node:fs/promises')
  await rename(path,path+'.original')
  await writeFile(path,'preservar')
  await page.eval(()=>document.querySelector('[data-activity-manage]').click())
  await waitFor(page,path=>[...document.querySelectorAll('[role=alert]')].some(e=>e.textContent.includes(path) && /ENOTDIR|ENOENT/.test(e.textContent)),path)
  assert.equal(await readFile(path,'utf8'),'preservar')
  await rm(path);await rename(path+'.original',path)
  await page.eval(()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Revalidar acesso').click())
  await waitFor(page,path=>[...document.querySelectorAll('[role=status]')].some(e=>e.textContent==='Escrita verificada em '+path),path)
  assert.equal(await page.eval(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='Revalidar acesso')),false)
})
