import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { desktop, waitFor } from './harness.mjs'

export const git = (cwd,...args) => execFileSync('git',['-c','user.email=test@example.org','-c','user.name=Teste',...args],{cwd,encoding:'utf8'}).trim()
const click = async (page,selector) => {
  await waitFor(page,sel => document.querySelector(sel) && !document.querySelector(sel).disabled,selector)
  await page.eval(sel => document.querySelector(sel).click(),selector)
}
export async function seedProjects(page, names, files={'README.md':'projeto\n'}) {
  const request = (action,target,payload={}) => page.eval((action,target,payload) => window.mirai.command({version:1,action,target,payload,operationId:crypto.randomUUID()}),action,target,payload)
  const selection=[]
  for(const name of names){
    const path=join(page.dir,name)
    mkdirSync(path)
    git(path,'init','-q','-b','main')
    git(path,'config','core.autocrlf','false')
    for(const [file,body] of Object.entries(files)){
      mkdirSync(join(path,file,'..'),{recursive:true})
      writeFileSync(join(path,file),body)
    }
    git(path,'add','.')
    git(path,'commit','-qm','base')
    git(path,'remote','add','origin',path)
    const {id}=await request('project.save',{environmentId:'test'},{path,reference:'main'})
    selection.push({projectId:id,reference:'main'})
  }
  await request('workspace.addProjects',page.scope,{selection})
  for(let tries=0;tries<100;tries++){
    const {projects}=await request('workspace.projects',page.scope)
    if(projects.every(p=>p.state==='Pronta')&&projects.length===names.length)return projects
    await new Promise(resolve=>setTimeout(resolve,100))
  }
  throw Error('Checkouts de teste indisponíveis')
}

const tab = (page,title)=>click(page,`[role="tab"][title="${title}"]`)
async function showExplorer(page) {
  await waitFor(page,()=>document.querySelector('[data-activity-manage]'))
  if(await page.eval(()=>!!document.querySelector('[data-explorer-toggle][aria-expanded=false]')))await click(page,'[data-explorer-toggle][aria-expanded=false]')
}
test('GIT painel recolhido pausa consultas e atualiza o status e o PR ao reabrir',async t=>{
  const page=await desktop(t)
  await seedProjects(page,['Api'])
  await showExplorer(page)
  await tab(page,'Arquivos')
  await waitFor(page,()=>document.querySelector('.tree-head-detail')?.textContent)
  await click(page,'button[data-explorer-toggle][aria-expanded=true]')
  await waitFor(page,()=>document.querySelector('#workspace-explorer').hidden)
  await page.fileRequests('start')
  const queries=async()=>(await page.fileRequests()).map(r=>r.action).filter(a=>a==='git.status'||a==='github.pr')
  await new Promise(resolve=>setTimeout(resolve,2500))
  assert.deepEqual(await queries(),[])
  await showExplorer(page)
  await t.waitFor(async()=>assert.deepEqual(new Set(await queries()),new Set(['git.status','github.pr'])),{timeout:8000})
})

test('ORDER-01 reordenação persiste nas três listas da atividade mantendo a raiz fixa',async t=>{
  const page=await desktop(t)
  await seedProjects(page,['Api','Site'])
  await click(page,'button[data-activity-manage]')
  await click(page,'button[aria-label="Subir Site"]')
  await waitFor(page,()=>document.querySelector('.managed-project strong')?.textContent==='Site')
  await page.reload()
  await click(page,'button[data-activity-manage]')
  await waitFor(page,()=>document.querySelector('.managed-project strong')?.textContent==='Site')
  await page.eval(()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Voltar à atividade').click())
  await showExplorer(page)
  for(const [title,expected] of [['Arquivos',['Rascunhos','Site','Api']],['Alterações',['Site','Api']],['Verificações',['Site','Api']]]){
    await tab(page,title)
    await waitFor(page,expected=>JSON.stringify([...document.querySelectorAll('.tree-head-name')].map(el=>el.textContent))===JSON.stringify(expected),expected)
  }
})

export async function expandProject(page,name){
  await waitFor(page,name=>[...document.querySelectorAll('.tree-root:not(.pending) .tree-head-name')].some(el=>name?el.textContent===name:!!el.closest('button').querySelector('.tree-head-detail')),name)
  await page.eval(name=>{
    const toggle=[...document.querySelectorAll('.tree-root:not(.pending) .tree-head-name')].find(el=>name?el.textContent===name:!!el.closest('button').querySelector('.tree-head-detail')).closest('button')
    if(toggle.ariaExpanded==='false')toggle.click()
  },name)
}
async function treeClick(page,name){
  await waitFor(page,name=>[...document.querySelectorAll('.tree-row .tree-name')].some(el=>el.textContent===name),name)
  await page.eval(name=>[...document.querySelectorAll('.tree-row .tree-name')].find(el=>el.textContent===name).click(),name)
}
const deletedFile='pasta antiga/interna/nota velha.txt'
async function deletedTree(t,staged=false){
  const page=await desktop(t)
  const [{path}]=await seedProjects(page,['Api'],{[deletedFile]:'conteúdo removido\n'})
  rmSync(join(path,'pasta antiga'),{recursive:true})
  if(staged)git(path,'add','-u')
  await showExplorer(page)
  await tab(page,'Arquivos')
  await expandProject(page,'Api')
  await treeClick(page,'pasta antiga')
  await treeClick(page,'interna')
  await waitFor(page,()=>document.querySelector('.tree-row.git-D .tree-name')?.textContent==='nota velha.txt')
  return {page,path}
}
async function gitStatusColors(page){
  return page.eval(()=>{
    const tokens={M:'--git-modified',U:'--git-untracked',A:'--added',D:'--removed',R:'--git-renamed',C:'--git-conflict'}
    const sample=document.createElement('span')
    document.body.append(sample)
    try{
      return Object.fromEntries(Object.entries(tokens).map(([letter,token])=>{
        sample.style.color=`var(${token})`
        return [letter,getComputedStyle(sample).color]
      }))
    }finally{sample.remove()}
  })
}

test('GIT-01 excluído permanece na árvore com ancestrais vermelho tachado e D',async t=>{
  for(const staged of [false,true]){
    const {page}=await deletedTree(t,staged)
    const colors=await gitStatusColors(page)
    const actual=await page.eval(()=>{
      const row=document.querySelector('.tree-row.git-D')
      const name=row.querySelector('.tree-name'),marker=row.querySelector('.tree-git')
      const names=['pasta antiga','interna','nota velha.txt']
      const path=[...document.querySelectorAll('.tree-row')].map(item=>[
        item.getAttribute('aria-level'),item.querySelector('.tree-name')?.textContent
      ]).filter(([,text])=>names.includes(text))
      return {path,marker:marker.textContent,strike:getComputedStyle(name).textDecorationLine,
        nameColor:getComputedStyle(name).color,markerColor:getComputedStyle(marker).color}
    })
    assert.deepEqual(actual,{path:[['1','pasta antiga'],['2','interna'],['3','nota velha.txt']],marker:'D',
      strike:'line-through',nameColor:colors.D,markerColor:colors.D})
  }
})
test('GIT-02 seleção de excluído abre o diff da exclusão',async t=>{
  for(const staged of [false,true])await t.test(staged?'exclusão movida ao índice antes do clique':'exclusão local',async ()=>{
    const {page,path}=await deletedTree(t)
    if(staged)git(path,'add','-u')
    await treeClick(page,'nota velha.txt')
    await waitFor(page,()=>{
      const view=document.querySelector('.diff-view')
      return view && !view.querySelector('[role="status"]')
    })
    const diff=await page.eval(()=>{
      const view=document.querySelector('.diff-view')
      return {heading:view.querySelector('h2')?.textContent??view.querySelector('p')?.textContent,
        removed:view.querySelector('.removed')?.textContent}
    })
    assert.deepEqual(diff,{heading:deletedFile+' · '+(staged?'No índice':'Alterações locais'),removed:'-conteúdo removido'})
  })
})
test('GIT-03 restauração e commit reconciliam a árvore de arquivos',async t=>{
  const {page,path}=await deletedTree(t)
  git(path,'restore','--',deletedFile)
  await waitFor(page,()=>[...document.querySelectorAll('.tree-row')].some(el=>el.querySelector('.tree-name')?.textContent==='nota velha.txt'&&!el.querySelector('.tree-git')))
  git(path,'rm','-q',deletedFile)
  await waitFor(page,()=>document.querySelector('.tree-row.git-D .tree-name')?.textContent==='nota velha.txt')
  git(path,'commit','-qm','remover nota')
  await waitFor(page,()=>![...document.querySelectorAll('.tree-row .tree-name')].some(el=>['pasta antiga','interna','nota velha.txt'].includes(el.textContent)))
})

export function seedConflict(path,file){
  const branch=git(path,'branch','--show-current')
  git(path,'switch','-qc','divergente')
  writeFileSync(join(path,file),'outra\n')
  git(path,'commit','-qam','outra')
  git(path,'switch','-q',branch)
  writeFileSync(join(path,file),'minha\n')
  git(path,'commit','-qam','minha')
  assert.throws(()=>git(path,'merge','divergente'))
  assert.ok(git(path,'ls-files','-u','--',file))
}

test('GIT-04 as duas listas aplicam a mesma cor e o mesmo marcador de status',async t=>{
  const page=await desktop(t)
  const [{path}]=await seedProjects(page,['Api'],{alterado:'base\n',excluido:'remover\n',origem:'mover\n',conflito:'base\n'})
  seedConflict(path,'conflito')
  writeFileSync(join(path,'alterado'),'edição\n')
  writeFileSync(join(path,'novo'),'novo\n')
  writeFileSync(join(path,'adicionado'),'adicionar\n')
  git(path,'add','adicionado')
  git(path,'mv','origem','destino')
  rmSync(join(path,'excluido'))
  await showExplorer(page)
  const expected={alterado:'M',novo:'U',adicionado:'A',excluido:'D',destino:'R',conflito:'C'}
  const colors=await gitStatusColors(page)
  assert.equal(new Set(Object.values(colors)).size,6)
  for(const [title,row,marker] of [['Arquivos','.tree-row','.tree-git'],['Alterações','.change-row','.change-letter']]){
    await tab(page,title)
    if(title==='Arquivos')await expandProject(page,'Api')
    await waitFor(page,marker=>document.querySelectorAll(marker).length===6,marker)
    const rows=await page.eval((row,marker)=>Object.fromEntries([...document.querySelectorAll(row)].filter(el=>el.querySelector(marker)).map(el=>{
      const name=el.querySelector('.tree-name'), badge=el.querySelector(marker)
      return [name.textContent,[badge.textContent,getComputedStyle(name).color,getComputedStyle(badge).color,getComputedStyle(name).textDecorationLine]]
    })),row,marker)
    for(const [name,letter] of Object.entries(expected))assert.deepEqual(rows[name],[letter,colors[letter],colors[letter],letter==='D'?'line-through':'none'],title+' '+name)
  }
})

test('GIT-08 grupos Git apresentam contagens caminhos ações e confirmação de descarte',async t=>{
  const page=await desktop(t)
  const [api,site]=await seedProjects(page,['Api','Site'],{'src/nota.txt':'base\n','conflito.txt':'início\n'})
  const path=api.path, branch=git(path,'branch','--show-current')
  git(path,'switch','-qc','outro')
  writeFileSync(join(path,'conflito.txt'),'um\n')
  git(path,'commit','-qam','um')
  git(path,'switch','-q',branch)
  writeFileSync(join(path,'conflito.txt'),'dois\n')
  git(path,'commit','-qam','dois')
  assert.throws(()=>git(path,'merge','outro'))
  writeFileSync(join(path,'src/nota.txt'),'índice\n')
  git(path,'add','src/nota.txt')
  writeFileSync(join(path,'src/nota.txt'),'local\n')
  writeFileSync(join(site.path,'src/nota.txt'),'site\n')
  await showExplorer(page)
  await tab(page,'Alterações')
  const group=`[data-root="changes:${api.projectId}"]`, other=`[data-root="changes:${site.projectId}"]`
  await waitFor(page,g=>document.querySelectorAll(g+' .change-group').length===3,group)
  const counts=g=>[...document.querySelectorAll(g+' .change-group')].map(el=>[el.ariaLabel,el.querySelector('.explorer-count').textContent])
  assert.deepEqual(await page.eval(counts,group),[['Conflitos','1'],['No índice','1'],['Alterações locais','1']])
  await waitFor(page,g=>document.querySelectorAll(g+' .change-group').length===1,other)
  assert.deepEqual(await page.eval(counts,other),[['Alterações locais','1']])
  const row=group+' [aria-label="Alterações locais"]'
  assert.equal(await page.eval(r=>document.querySelector(r+' .change-file').title,row),'src/nota.txt')
  await click(page,row+' [aria-label="Descartar src/nota.txt"]')
  await waitFor(page,()=>document.querySelector('dialog[open] h2')?.textContent.includes('Descartar'))
  await click(page,'dialog .dialog-actions button:first-child')
  assert.equal(readFileSync(join(path,'src/nota.txt'),'utf8'),'local\n')
  await click(page,row+' [aria-label="Descartar src/nota.txt"]')
  await click(page,'dialog button.danger')
  await waitFor(page,r=>!document.querySelector(r),row)
  assert.equal(readFileSync(join(path,'src/nota.txt'),'utf8'),'índice\n')
  assert.equal(readFileSync(join(site.path,'src/nota.txt'),'utf8'),'site\n')
  await click(page,group+' [aria-label="Retirar tudo do índice"]')
  await click(page,group+' [aria-label="Adicionar tudo ao índice"]')
  await waitFor(page,g=>document.querySelector(g+' [aria-label="No índice"] .change-file')?.title==='src/nota.txt',group)
  assert.ok(git(path,'ls-files','-u','--','conflito.txt').length>0)
  assert.equal(git(site.path,'diff','--cached','--name-only'),'')
})

test('GIT-09 stage e unstage da renomeação operam sobre os dois caminhos',async t=>{
  const page=await desktop(t), from='antiga/linha [1].txt', to='nova/linha final.txt'
  const [{path}]=await seedProjects(page,['Api'],{[from]:'mover\n'})
  mkdirSync(join(path,'nova'))
  renameSync(join(path,from),join(path,to))
  await showExplorer(page)
  await tab(page,'Alterações')
  const pair=from+' → '+to
  for(const [title,next] of [['Alterações locais','Adicionar ao índice'],['No índice','Retirar do índice'],['Alterações locais',null]]){
    const row=`.change-group[aria-label="${title}"] .change-row`
    await waitFor(page,(sel,pair)=>document.querySelector(sel+' .tree-dir')?.textContent===pair,row,pair)
    assert.equal(await page.eval(s=>document.querySelector(s+' .change-letter').textContent,row),'R')
    assert.equal(git(path,'ls-files','--',from,to),title==='No índice'?to:from)
    if(next)await click(page,row+` button[aria-label="${next} ${to}"]`)
  }
})

test('GIT-10 Abrir o arquivo mostra a cópia local e o nome continua abrindo o diff',async t=>{
  const page=await desktop(t)
  const [{path}]=await seedProjects(page,['Api'],{'nota.txt':'base\n','antiga.txt':'movida\n','excluída.txt':'removida\n'})
  writeFileSync(join(path,'nota.txt'),'índice\n')
  git(path,'add','nota.txt')
  writeFileSync(join(path,'nota.txt'),'local\n')
  renameSync(join(path,'antiga.txt'),join(path,'nova.txt'))
  rmSync(join(path,'excluída.txt'))
  await showExplorer(page)
  await tab(page,'Alterações')
  for(const [group,file,text] of [['No índice','nota.txt','local'],['Alterações locais','nova.txt','movida']]){
    const section='.change-group[aria-label="'+group+'"]'
    await click(page,section+' [aria-label="Abrir o arquivo '+file+'"]')
    await waitFor(page,absolute=>document.querySelector('.file-view .file-crumbs')?.title===absolute,join(path,file))
    await waitFor(page,text=>document.querySelector('.code-editor .view-line')?.innerText===text,text)
  }
  assert.equal(await page.eval(()=>document.querySelector('[aria-label="Abrir o arquivo excluída.txt"]').disabled),true)
  await click(page,'.change-row.git-D .change-file')
  await waitFor(page,()=>document.querySelector('.diff-view .removed')?.textContent==='-removida')
  await page.chord('Mod+W')
  await waitFor(page,()=>!document.querySelector('.diff-view'))
  await page.chord('Mod+Shift+T')
  await waitFor(page,()=>document.querySelector('.diff-view .removed')?.textContent==='-removida')
})

test('diff de arquivo usa as duas versões e o diff de projeto exibe os blocos do Git', async t => {
  const page=await desktop(t)
  const before=Array.from({length:90},(_,n)=>'linha '+(n+1))
  const [{path}]=await seedProjects(page,['Api'],{'nota.txt':before.join('\n')+'\n','foto.bin':Buffer.from([0,1])})
  const after=before.slice()
  after[4]='nova primeira'
  after[72]='nova última'
  writeFileSync(join(path,'nota.txt'),after.join('\n')+'\n')
  writeFileSync(join(path,'foto.bin'),Buffer.from([0,2]))
  await showExplorer(page)
  await tab(page,'Alterações')
  await waitFor(page,()=>document.querySelector('.explorer-badge')?.textContent==='2')
  assert.equal(await page.eval(()=>{const tab=document.querySelector('.explorer-badge').parentElement;return tab.ariaLabel}), 'Alterações 2')
  assert.equal(await page.eval(()=>document.querySelector('.explorer-badge').parentElement.textContent.trim()),'Alterações 2')
  await click(page,'.change-file[title="nota.txt"]')
  await waitFor(page,()=>document.querySelector('.monaco-diff-editor .line-delete') && document.querySelector('.monaco-diff-editor .line-insert'))
  const editorNames=()=>page.eval(()=>[...document.querySelectorAll('.monaco-diff-editor [role=textbox]')].map(element=>element.ariaLabel))
  assert.deepEqual(await editorNames(),['Arquivo original','Arquivo modificado'])
  const layout=await page.eval(()=>{
    const box=selector=>document.querySelector(selector).getBoundingClientRect()
    const view=box('.diff-view'), bar=box('.diff-view .file-bar'), editor=box('.file-diff-editor')
    return {height:bar.height,top:editor.top-view.top,width:view.width-editor.width,bottom:view.bottom-editor.bottom,
      selected:document.querySelector('.change-file[aria-current="page"]')?.title}
  })
  assert.deepEqual(layout,{height:32,top:32,width:0,bottom:0,selected:'nota.txt'})
  await click(page,'button[data-diff-mode="split"]')
  await waitFor(page,()=>[...document.querySelectorAll('.monaco-diff-editor.side-by-side .editor.modified .view-line')].some(e=>e.innerText.replaceAll('\u00a0',' ')==='nova primeira'))
  assert.ok(await page.eval(()=>document.querySelector('.editor.original .view-lines').textContent.includes('linha\u00a05')))
  assert.deepEqual(await editorNames(),['Arquivo original','Arquivo modificado'])
  await click(page,'button[aria-label="Abrir diff do projeto Api"]')
  await waitFor(page,()=>document.querySelector('.patch-layout.split .patch-pane'))
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.patch-pane:last-child .patch-code')].map(e=>e.textContent).filter(s=>s.startsWith('nova'))),['nova primeira','nova última'])
  assert.ok(await page.eval(()=>document.querySelector('.patch-pane .patch-gap').textContent.includes('omitida')))
  const fileTab='[role=tab][title="Diff · nota.txt"]'
  const projectTab='[role=tab][title="Diff · Api"]'
  const scroller='.editor.modified .editor-scrollable'
  const slider=scroller+' .scrollbar.vertical .slider'
  await click(page,fileTab)
  await waitFor(page,selector=>document.querySelector(selector),slider)
  const point=await page.eval(selector=>{
    const rect=document.querySelector(selector).getBoundingClientRect()
    return [rect.left+80,rect.top+80]
  },scroller)
  await page.wheel(...point,0,780)
  const position=await t.waitFor(async()=>{
    const top=await page.eval(selector=>parseFloat(document.querySelector(selector)?.style.top),slider)
    assert.ok(top>0)
    return top
  })
  await click(page,projectTab)
  await click(page,fileTab)
  await waitFor(page,(selector,top)=>parseFloat(document.querySelector(selector)?.style.top)===top,slider,position)
  await click(page,projectTab)
  await waitFor(page,()=>document.querySelector('.patch-layout.split .patch-pane'))
  await click(page,'button[data-diff-mode="unified"]')
  await waitFor(page,()=>document.querySelector('.patch-layout.unified'))
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.patch-layout .added .patch-code')].map(e=>e.textContent)),['nova primeira','nova última'])
  assert.ok(await page.eval(()=>[...document.querySelectorAll('.diff-body .patch-file')].some(el=>el.textContent==='nota.txt')))
  assert.ok(await page.eval(()=>document.querySelector('.diff-body .patch-file').title.startsWith('diff --git ')))
  await click(page,'.change-file[title="foto.bin"]')
  await waitFor(page,()=>document.querySelector('.diff-view')?.innerText.includes('Arquivo binário'))
  assert.equal(await page.eval(()=>!!document.querySelector('.monaco-diff-editor')),false)
})

async function point(page,selector,dx=12,dy=8) {
  return page.eval(async(s,x,y)=>{
    const cell=document.querySelector(s)
    if(cell?.matches('.patch-code'))cell.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})
    let previous='',stable=0
    for(let frame=0;frame<90;frame++){
      await new Promise(resolve=>requestAnimationFrame(resolve))
      const el=document.querySelector(s),box=el.getBoundingClientRect(),point=[box.left+x,box.top+y]
      if(el.matches('.patch-code')){
        const pane=el.closest('.patch-pane').getBoundingClientRect()
        point[0]=Math.max(point[0],pane.left+pane.width/2)
      }
      const current=point.join(',')
      stable=current===previous?stable+1:0
      previous=current
      if(stable>=3 && (!el.matches('.patch-code') || el.contains(document.elementFromPoint(...point))))return point
    }
    throw Error('Ponto de leitura indisponível: '+s)
  },selector,dx,dy)
}

async function longGitDiff(t) {
  const page=await desktop(t)
  const original='old'+ 'abcdefgh'.repeat(640)+'end'
  const modified='new'+ 'abcdefgh'.repeat(640)+'end'
  const common=Array.from({length:120},(_,i)=>'contexto '+i)
  const before=[original,...common,'antes'].join('\n'), after=[modified,...common,'depois'].join('\n')
  const [{path}]=await seedProjects(page,['Api'],{'longo.txt':before})
  writeFileSync(join(path,'longo.txt'),after)
  await showExplorer(page)
  await tab(page,'Alterações')
  await click(page,'.change-file[title="longo.txt"]')
  await waitFor(page,()=>document.querySelector('.line-delete-selectable .view-line'))
  await page.clickAt(...await point(page,'.line-delete-selectable .view-line'),2)
  assert.equal(await page.eval(()=>getSelection().toString()),original)
  await click(page,'button[data-diff-mode="split"]')
  await waitFor(page,()=>document.querySelector('.side-by-side .line-insert'))
  for(const [side,body] of [['original',before],['modified',after]]){
    const pane='.editor.'+side
    await page.clickAt(...await point(page,pane+' .view-lines'))
    await page.selectAll()
    const copied=await page.eval(()=>{
      // Monaco handles the current keyboard selection. This event's transfer is private to the renderer.
      const transfer=new DataTransfer()
      document.activeElement.dispatchEvent(new ClipboardEvent('copy',{clipboardData:transfer,bubbles:true,cancelable:true,composed:true}))
      return transfer.getData('text/plain')
    })
    assert.equal(copied.replaceAll('\r',''),body)
  }
  const scrollPoint=await point(page,'.editor.modified',100,110)
  for(let i=0;i<50;i++)await page.wheel(...scrollPoint,0,600)
  await waitFor(page,()=>document.querySelector('.editor.modified .view-lines')?.textContent.includes('depois'))
  await click(page,'button[aria-label="Abrir diff do projeto Api"]')
  await waitFor(page,()=>document.querySelector('.patch-layout.split .added .patch-code')?.textContent.endsWith('end'))
  for(const mode of ['split','unified']){
    await click(page,`button[data-diff-mode="${mode}"]`)
    const layout='.patch-layout.'+mode
    await waitFor(page,s=>document.querySelector(s+' .added .patch-code'),layout)
    const sel=layout+' .added .patch-code'
    await page.clickAt(...await point(page,sel),2)
    assert.equal(await page.eval(()=>getSelection().toString()),modified)
    const pane=layout+' .patch-column:last-child .patch-pane'
    await page.wheel(...await point(page,pane),1500,0)
    await waitFor(page,s=>document.querySelector(s).scrollLeft>0,pane)
    assert.notEqual(...await page.eval(s=>['.added','.removed'].map(cls=>getComputedStyle(document.querySelector(s+' '+cls)).backgroundColor),layout))
  }
}

async function sendChat(page,text) {
  await waitFor(page,()=>document.querySelector('.composer-field textarea'))
  await page.eval(()=>document.querySelector('.composer-field textarea').focus())
  await page.type(text)
  await page.key('Enter')
}
async function openEditCard(page) {
  await waitFor(page,()=>document.querySelector('.turn-fold'))
  if(await page.eval(()=>!!document.querySelector('.turn-fold[aria-expanded="false"]')))await click(page,'.turn-fold')
  await click(page,'.tool-toggle')
  await waitFor(page,()=>document.querySelector('.diff-card .patch-layout'))
}
async function codexDiff(t,markdownLink=false) {
  const page=await desktop(t,'protocol')
  const [{path,worktreeId}]=await seedProjects(page,['Api'],{'nota.txt':'uma\nantiga\núltima\n','segunda.txt':'antes\n'})
  await waitFor(page,()=>document.querySelector('.picker-trigger'))
  await click(page,'.picker-trigger')
  const model='.picker-model-row[data-provider=codex][data-model="fixture/codex"] .picker-model-select'
  await waitFor(page,selector=>document.querySelector(selector),model)
  await click(page,model)
  await click(page,'.picker-footer .primary')
  await waitFor(page,()=>document.querySelector('.picker-trigger [data-provider=codex]'))
  if(markdownLink)writeFileSync(join(page.dir,'activities','desktop-test','nota.txt'),'homônima da raiz\n')
  await sendChat(page,'EDITAR '+worktreeId+(markdownLink?' LINK':''))
  await waitFor(page,()=>document.querySelector('.assistant-author[data-provider="codex"]'))
  assert.equal(readFileSync(join(path,'nota.txt'),'utf8'),'uma\nnova\núltima\n')
  await openEditCard(page)
  assert.equal(await page.eval(()=>document.querySelectorAll('.tool-row .tool-path').length),1)
  return {page,path,worktreeId}
}
const pairFromPatch=()=>['.removed','.added'].map(kind=>[...document.querySelectorAll('.patch-layout '+kind+' .patch-code')].map(e=>e.textContent))
const modeButton=mode=>`button[data-diff-mode="${mode}"]`
test('DIFF-01 arquivo projeto e chat mostram as mesmas alterações nos dois modos',async t=>{
  const {page}=await codexDiff(t)
  for(const surface of ['cartão','arquivo','projeto']){
    if(surface==='arquivo'){
      await showExplorer(page)
      await tab(page,'Alterações')
      await click(page,'.change-file[title="nota.txt"]')
    }
    if(surface==='projeto')await click(page,'button[aria-label="Abrir diff do projeto Api"]')
    for(const mode of ['unified','split']){
      await click(page,modeButton(mode))
      if(surface==='arquivo'){
        await waitFor(page,mode=>{const e=document.querySelector('.monaco-diff-editor');return e && e.classList.contains('side-by-side')===(mode==='split') &&
          e.innerText.includes('antiga') && e.innerText.includes('nova') && e.querySelector('.line-insert') && e.querySelector('.line-delete')},mode)
        if(mode==='split')assert.deepEqual(await page.eval(()=>['original','modified'].map(s=>[...document.querySelectorAll('.editor.'+s+' .view-line')].slice(0,3).map(e=>e.textContent))),[['uma','antiga','última'],['uma','nova','última']])
      }else{
        await waitFor(page,mode=>document.querySelector('.patch-layout.'+mode),mode)
        assert.deepEqual(await page.eval(pairFromPatch),[['antiga'],['nova']],surface+'/'+mode)
        assert.equal(await page.eval(()=>document.querySelectorAll('.patch-pane').length),mode==='split'?2:1)
      }
    }
  }
})
test('cartão abre o arquivo do checkout e link de Markdown preserva o homônimo da raiz',async t=>{
  const {page,path}=await codexDiff(t,true)
  await click(page,'.tool-row .tool-path')
  await waitFor(page,path=>document.querySelector('.file-crumbs')?.title===path,join(path,'nota.txt'))
  await waitFor(page,()=>document.querySelector('.code-editor .view-lines')?.innerText.includes('nova'))
  await tab(page,'Sessão 1')
  await click(page,'.chat-markdown a[href="nota.txt"]')
  await waitFor(page,path=>document.querySelector('.file-crumbs')?.title===path,join(page.dir,'activities','desktop-test','nota.txt'))
  await waitFor(page,()=>document.querySelector('.code-editor .view-lines')?.innerText.replaceAll('\u00a0',' ').includes('homônima da raiz'))
})
test('DIFF-02 próximo diff reutiliza o último modo salvo',async t=>{
  const {page,path}=await codexDiff(t)
  await click(page,modeButton('split'))
  await showExplorer(page)
  await tab(page,'Alterações')
  await click(page,'button[aria-label="Abrir diff do projeto Api"]')
  await waitFor(page,()=>document.querySelector('.patch-layout.split'))
  await click(page,'.change-file[title="nota.txt"]')
  await waitFor(page,()=>document.querySelector('.monaco-diff-editor.side-by-side .line-insert'))
  await click(page,modeButton('unified'))
  writeFileSync(join(path,'segunda.txt'),'agora\n')
  await page.reload()
  await showExplorer(page)
  await tab(page,'Alterações')
  await click(page,'.change-file[title="segunda.txt"]')
  await waitFor(page,()=>document.querySelector('.monaco-diff-editor:not(.side-by-side)')?.innerText.includes('agora'))
  assert.equal(await page.eval(()=>document.querySelector('[data-diff-mode=unified]').ariaPressed),'true')
  await click(page,modeButton('split'))
  await page.reload()
  await waitFor(page,()=>document.querySelector('.monaco-diff-editor.side-by-side')?.innerText.includes('agora'))
})

test('DIFF-03 texto longo permite rolagem seleção integral e distinção de adições e remoções',async t=>{
  await t.test('linhas longas no diff de arquivo e no patch do projeto permitem ler e copiar o conteúdo integral',longGitDiff)
  await t.test('cartão virtualizado preserva trechos descontínuos, seleção e rolagem em cada disposição',async t=>{
    const page=await desktop(t)
    await sendChat(page,'Mostrar trechos')
    await openEditCard(page)
    for(const mode of ['split','unified']){
      await click(page,modeButton(mode))
      const layout='.diff-card .patch-layout.'+mode
      await waitFor(page,s=>document.querySelector(s+' .patch-pane'),layout)
      assert.deepEqual(await page.eval(s=>[...document.querySelectorAll(s+' .patch-column:first-child .patch-gap')].map(e=>e.textContent),layout),['2 linhas omitidas','45 linhas omitidas'])
      const cells=await page.eval(s=>['.removed','.added'].map(k=>{const el=document.querySelector(s+' '+k);return [el.querySelector('.patch-number[data-number]').dataset.number,el.querySelector('.patch-code').textContent,getComputedStyle(el).backgroundColor]}),layout)
      assert.deepEqual(cells.map(([number,body])=>[number,body]),[['3','antes'],['3','depois'+'ab'.repeat(1800)]])
      assert.notEqual(cells[0][2],cells[1][2])
      const pane=layout+' .patch-column:last-child .patch-pane'
      await page.eval(s=>document.querySelector(s).scrollIntoView({block:'center'}),layout+' .added')
      await page.clickAt(...await point(page,layout+' .added .patch-code'),2)
      assert.equal(await page.eval(()=>getSelection().toString()),cells[1][1])
      await page.wheel(...await point(page,pane),1400,0)
      await waitFor(page,s=>document.querySelector(s).scrollLeft>0,pane)
      await page.wheel(...await point(page,pane),0,2400)
      await waitFor(page,s=>{const p=document.querySelector(s);return p.scrollTop+p.clientHeight>=p.scrollHeight-1},pane)
      assert.ok(await page.eval(s=>{const p=document.querySelector(s),end=[...p.querySelectorAll('.patch-code')].at(-1);return end.textContent==='fim' && end.getBoundingClientRect().bottom<=p.getBoundingClientRect().bottom},pane))
    }
    assert.equal(await page.eval(()=>document.querySelectorAll('.diff-card .monaco-editor').length),0)
    await sendChat(page,'Histórico longo')
    await waitFor(page,()=>Number([...document.querySelectorAll('.timeline-row[data-index]')].at(-1)?.dataset.index)>75)
    await page.eval(()=>{const el=document.querySelector('.history-scroll');el.scrollTop=el.scrollHeight})
    await waitFor(page,()=>!document.querySelector('.diff-card'))
    assert.ok(await page.eval(()=>document.querySelectorAll('.timeline-row').length<50))
    await page.eval(()=>{document.querySelector('.history-scroll').scrollTop=0})
    await waitFor(page,()=>document.querySelector('.diff-card .patch-layout.unified'))
    await click(page,'.tool-toggle')
    assert.equal(await page.eval(()=>document.querySelectorAll('.diff-card .patch-pane').length),0)
  })
})

test('REV LOC-01 lista e diffs de arquivo e projeto usam No índice e Alterações locais',async t=>{
  const page=await desktop(t)
  const [{path}]=await seedProjects(page,['Api'],{'nota.txt':'original\n'})
  writeFileSync(join(path,'nota.txt'),'indexada\n')
  git(path,'add','nota.txt')
  writeFileSync(join(path,'nota.txt'),'local\n')
  await showExplorer(page)
  await tab(page,'Alterações')
  await waitFor(page,()=>document.querySelectorAll('.change-group').length===2)
  assert.deepEqual(await page.eval(()=>[...document.querySelectorAll('.change-group')].map(group=>group.ariaLabel)),['No índice','Alterações locais'])
  for(const [label,before,after] of [['No índice','original','indexada'],['Alterações locais','indexada','local']]){
    await click(page,'.change-group[aria-label="'+label+'"] .change-file')
    await click(page,'button[data-diff-mode=split]')
    await waitFor(page,(label,after)=>document.querySelector('.diff-section h2')?.textContent==='nota.txt · '+label &&
      document.querySelector('.editor.modified .view-line')?.innerText===after,label,after)
    const texts=await page.eval(()=>['original','modified'].map(side=>document.querySelector('.editor.'+side+' .view-line').innerText))
    assert.deepEqual(texts,[before,after])
  }
  await click(page,'button[aria-label="Abrir diff do projeto Api"]')
  await waitFor(page,()=>document.querySelectorAll('.diff-section .patch-layout').length>=2)
  const sections=await page.eval(()=>[...document.querySelectorAll('.diff-section')].map(section=>[
    section.querySelector('h2').textContent,section.querySelector('.removed .patch-code')?.textContent,section.querySelector('.added .patch-code')?.textContent]))
  assert.deepEqual(sections,[['No índice','original','indexada'],['Alterações locais','indexada','local']])
})
