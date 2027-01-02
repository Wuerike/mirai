import {diagnostics} from '../../ui/src/tabs/diagnostics'
import {updateActions,updateFailure} from '../../ui/src/updates/actionRecovery'
import {checkController,checkedUpdate} from '../../ui/src/updates/checkRecovery'
import type {UpdateSnapshot} from '@mirai/contracts'
import {exportController} from '../../ui/src/settings/exportRecovery'
import {importController} from '../../ui/src/settings/importRecovery'
import {conflictController as preferenceConflictController,readConflicts,protectedConflict} from '../../ui/src/settings/preferenceConflict'
import {jsonController,jsonProblem} from '../../ui/src/settings/jsonRecovery'
import {archiveInput} from '../../ui/src/settings/archiveField'
import {appearanceBlocked,inlineAppearance,readColorPreview,unavailableTheme} from '../../ui/src/settings/appearanceRecovery'
import {shortcutRecovery,shortcutProblem} from '../../ui/src/settings/shortcutRecovery'
import {canRepeatChoice,sessionChoice,sessionField} from '../../ui/src/settings/sessionRetry'
import {preferenceInput} from '../../ui/src/settings/preferenceField'
import {resetController,requiresResetReview,type ResetRequest} from '../../ui/src/settings/resetRecovery'
import {mcpToolController,readableTool} from '../../ui/src/chat/panels/mcpToolRecovery'
import {checkMcpContext,mcpAccessFailure,mcpLoginUrl,mcpResourceText,mcpToggleOutcome} from '../../ui/src/chat/panels/mcpAccess'
import {checkedMcp,checkMcpReload,keepMcp,mcpFailure} from '../../ui/src/chat/panels/mcpRecovery'
import {failedSkills,skillFailure} from '../../ui/src/chat/panels/skillsRecovery'
import {checkedStatus,statusController,statusDiagnostic} from '../../ui/src/chat/panels/statusRecovery'
import {questionsOf,emptyAnswers,collectAnswers,pickAnswer,typeAnswer,draftText} from '../../ui/src/chat/questionDraft'
import {responseController} from '../../ui/src/chat/responseRecovery'
import {handoffController} from '../../ui/src/chat/handoffRecovery'
import {checkedCatalog,configurationController} from '../../ui/src/chat/modelRecovery'
import {modeController} from '../../ui/src/chat/modeRecovery'
import {queueController,editConflict} from '../../ui/src/chat/queueRecovery'
import {menuSources,fileSuggestions,checkedSkills,type Source as SuggestionSource} from '../../ui/src/chat/suggestionRecovery'
import {checkedCommands} from '../../ui/src/chat/agentCommands'
import {attachmentHeader,attachmentRefusal,checkedAttachments,readAttachment} from '../../ui/src/chat/attachmentRecovery'
import {activeTurn,submitCommand,submissionIssue,verifySubmission} from '../../ui/src/chat/submission'
import {latestTasks,subagentTab,taskHistory} from '../../ui/src/chat/subagents'
import {checkedPull,currentChecks,pullReader} from '../../ui/src/explorer/checksRecovery'
import {diffPreference} from '../../ui/src/diff/diffPreference'
import {indexController,checkedIndex} from '../../ui/src/explorer/changesRecovery'
import {loadImagePreview} from '../../ui/src/files/imageLoad'
import {documentProblem,revealProblem} from '../../ui/src/files/fileRecovery'
import {checkedPage,checkedSubmission,checkTerminal,terminalFailure,openShell} from '../../ui/src/worktrees/terminalViewRecovery'
import {checkedTerminals,terminalDirectory} from '../../ui/src/worktrees/terminalRecovery'
import {checkedSearch,searchReader} from '../../ui/src/explorer/searchRecovery'
import {trashController,trashSelection} from '../../ui/src/explorer/trashRecovery'
import {transferController} from '../../ui/src/explorer/transferRecovery'
import {moved as movedTreeItems} from '../../ui/src/explorer/operations'
import {nameController,nameLocked} from '../../ui/src/explorer/nameRecovery'
import {checkDrafts,checkedDirectory,directoryReader} from '../../ui/src/explorer/treeRecovery'
import {rootController,availableRoot,checkoutFailure,openRootTool} from '../../ui/src/explorer/rootRecovery'
import {deletionController,deletionKey} from '../../ui/src/lifecycle/deletionRecovery'
import {checkedCleanup,cleanupController,cleanupPreferences} from '../../ui/src/lifecycle/cleanupRecovery'
import {checkedMemory,memoryController} from '../../ui/src/lifecycle/memoryRecovery'
import {archiveController,checkedPreview,folderArchiveFor,validRetention} from '../../ui/src/lifecycle/archiveRecoveryState'
import {lifecycleKey,sessionLifecycle} from '../../ui/src/sessions/lifecycleRecovery'
import {resolveTitleDecision} from '../../ui/src/sessions/titleDecision'
import {checkedProjects,projectManager} from '../../ui/src/workspaces/managedProjects'
import {resolveRename} from '../../ui/src/workspaces/renameRecovery'
import {accessChecks,probeFailure} from '../../ui/src/workspaces/accessProbe'
import {previewPath,resolveCreation} from '../../ui/src/workspaces/creationRecovery'
import {removeRegistration,reviewRemoval} from '../../ui/src/projects/removalRecovery'
import {checkedPulls,originChanged,pullsFailure,retainedPulls} from '../../ui/src/projects/pullRequests'
import {synchronize,verifySync} from "../../ui/src/projects/projectSync"
import {changeDefaultBranch,checkedDetails,launchProjectEditor} from '../../ui/src/projects/projectDetails'
import {branchRejection,readProjectBranches} from '../../ui/src/projects/projectBranches'
import {createProjectCatalog} from '../../ui/src/projects/projectCatalog'
import {closeLogin,loginView} from '../../ui/src/settings/loginTerminal'
import {openAgentLogin} from '../../ui/src/settings/loginRecovery'
import {createInitialCommit,createFolderRegistry,guideProjects,prepareFolder,registerFolder,selectedFolders} from '../../ui/src/projects/guideFolders'
import {guideCatalogFailure} from '../../ui/src/settings/guideCatalog'
import {catalogFailure,confirmedEfforts} from '../../ui/src/settings/catalogRecovery'
import {saveGuideAccess} from '../../ui/src/settings/guideAccessSave'
import {profile as savedProfile,updateSettings as changePreferences,confirmedPreference,confirmsChange,saveDocument as saveProfileDocument,savePreferencePair as saveProfilePair} from '../../ui/src/settings/profile'
import {checkedInventory,detectionIssue,checkAgents} from '../../ui/src/settings/agentDetection'
import './fixtures/portuguese'
import {readUsage,usageIssue,usageResult} from '../../ui/src/subscriptionRecovery'
import {observeEnvironment,serviceFailure,serviceHint} from '../../ui/src/serviceRecovery'
import type {StreamUpdate} from '@mirai/contracts'
import {startupEnvironments,startupFailure,finishFirstUse} from '../../ui/src/startup'
import {clearWindowIssue,saveNavigation,windowAction,windowIssues,retryWindowIssue} from '../../ui/src/windowRecovery'
import { createTabQueue, flushTabs, stripKey } from "../../ui/src/tabs/useTabStrips"
import type { TabIssue } from "../../ui/src/tabs/tabRecovery"
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import fs from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { ApplicationError, command, tabKey, untitledDraftPath, type UntitledTab, type TabStrip, type Command, type Data, type Target } from '@mirai/contracts'
import { languageOf } from '../../ui/src/files/languages'
import { resolveClose } from '../../ui/src/files/closeDraft'
import { SaveConfirmation,FileDraftEditor,loadEditor,loadUnsaved,draftsKnown,pendingDraft,writeDraft,saveUntitledFile } from '../../ui/src/files/editorDrafts'
import { parseGitPatch, projectPatch, toolDiff } from '../../ui/src/chat/diff'
import { lineLinks,relativePath } from '../../ui/src/files/fileLinks'
import { markdownRanges } from '../../ui/src/files/codeFolding'
import { formatSnippet, markdownSnippet, sourceSnippet } from '../../ui/src/files/snippets'
import { expand, mentionName, mentionParts, shorten, workspacePath } from '../../ui/src/chat/mentions'
import { imageType, viewsOf } from '../../ui/src/files/views'
import { keepLayout } from '../../ui/src/files/markdownSource'
import { splitFrontMatter, blocks as markdownBlocks, markdownExtensions } from '../../ui/src/files/MarkdownEditor'
import { chatsFor, dispatch } from '../src/commands'
import { Store } from '../src/storage/database'

const env = { environmentId: 'test' }

async function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'mirai-editor-'))
  const old = process.env.MIRAI_WORKSPACE_ROOT
  process.env.MIRAI_WORKSPACE_ROOT = join(dir, 'workspaces')
  const store = new Store(join(dir, 'mirai.sqlite'), env.environmentId), chats = chatsFor(store)
  t.after(async () => {
    if (store.sql.isOpen) { await chats.close(); store.close() }
    if (old === undefined) delete process.env.MIRAI_WORKSPACE_ROOT; else process.env.MIRAI_WORKSPACE_ROOT = old
    rmSync(dir, { recursive: true, force: true })
  })
  const call = (action: string, target: Target, payload: Data = {}) => dispatch(store, command(action, target, payload))
  const activity = await call('workspace.create', env, { title: 'Editor', selection: [], accessMode: 'full-access' })
  const session=store.events(0).find(event=>event.kind==='workspace.created')?.payload.initialSession as Target
  return { dir, store, chats, scope: activity.target as Target, root: String(activity.path), session, call }
}

test('draft.list lista só os arquivos com rascunho diferente do disco', async t => {
  const f = await fixture(t)
  writeFileSync(join(f.root, 'a.txt'), 'a')
  writeFileSync(join(f.root, 'b.txt'), 'b')
  const a = await f.call('draft.read', f.scope, { path: 'a.txt' })
  await f.call('draft.put', f.scope, { path: 'a.txt', content: 'a2', revision: a.revision, base: a.base })
  const b = await f.call('draft.read', f.scope, { path: 'b.txt' })
  const put = await f.call('draft.put', f.scope, { path: 'b.txt', content: 'b2', revision: b.revision, base: b.base })
  assert.deepEqual((await f.call('draft.list', f.scope)).drafts, [{ worktreeId: '', path: 'a.txt' }, { worktreeId: '', path: 'b.txt' }])
  // Writing the saved text back is how "Não salvar" drops a draft.
  await f.call('draft.put', f.scope, { path: 'b.txt', content: 'b', revision: put.revision, base: put.base })
  assert.deepEqual((await f.call('draft.list', f.scope)).drafts, [{ worktreeId: '', path: 'a.txt' }])
})

test('draft.put concorrente rejeita a edição atrasada e preserva a vencedora após reiniciar', async t => {
  const { root, scope, dir, store, chats, call } = await fixture(t)
  const path = 'revisão [1].txt'
  writeFileSync(join(root, path), 'original')
  const { revision, base } = await call('draft.read', scope, { path })
  const put = command('draft.put', scope, { path, revision, base, content: 'edição atual' })
  const [written] = await Promise.all([
    dispatch(store, put),
    assert.rejects(call('draft.put', scope, { path, revision, base, content: 'atrasada' }),
      error => error instanceof ApplicationError && error.issue.code === 'theDraftRevisionChanged'),
  ])
  assert.equal(written.revision, 1)
  assert.deepEqual(await dispatch(store, put), written)
  await chats.close()
  store.close()

  const reopened = new Store(join(dir, 'mirai.sqlite'), env.environmentId)
  try {
    const draft = await dispatch(reopened, command('draft.read', scope, { path }))
    assert.equal(draft.content, 'edição atual')
    assert.equal(draft.revision, written.revision)
    assert.equal(draft.dirty, true)
    assert.equal(draft.base, base)
    assert.equal(readFileSync(join(root, path), 'utf8'), 'original')
  } finally {
    await chatsFor(reopened).close()
    reopened.close()
  }
})

test('Untitled persiste separado do disco, salva no lugar da aba e descarta sem criar arquivo', async t=>{
  const f=await fixture(t), original=await f.call('tabs.read',f.scope) as TabStrip
  const file:UntitledTab={kind:'untitled',target:f.scope,id:crypto.randomUUID(),number:1}
  const key=tabKey(file), path=untitledDraftPath(file.id)
  const before=readdirSync(f.root)
  const opened=await f.call('tabs.save',f.scope,{revision:original.revision,tabs:[...original.tabs,file],selected:key}) as TabStrip
  const blank=await f.call('draft.read',f.scope,{path})
  assert.equal(blank.content,'');assert.equal(blank.dirty,false)
  assert.deepEqual(readdirSync(f.root),before)
  const created=await f.call('draft.put',f.scope,{path,revision:blank.revision,base:blank.base,content:'Minha nota\nMais texto'})
  assert.equal(created.dirty,true)
  assert.deepEqual(readdirSync(f.root),before)
  const list=await f.call('draft.list',f.scope)
  assert.deepEqual(list.drafts,[])
  assert.deepEqual(list.untitled,[{worktreeId:'',path,title:'Minha nota'}])
  const stored=await f.call('draft.read',f.scope,{path})
  assert.equal(stored.content,'Minha nota\nMais texto')
  writeFileSync(join(f.root,'existente.txt'),'original')
  const save={path,revision:created.revision,destination:f.scope,filePath:'existente.txt'}
  await assert.rejects(f.call('draft.saveUntitled',f.scope,save),error=>error instanceof ApplicationError&&error.issue.code==='anItemWithThatNameAlreadyExists')
  assert.equal(readFileSync(join(f.root,'existente.txt'),'utf8'),'original')
  assert.equal((await f.call('draft.read',f.scope,{path})).content,stored.content)
  mkdirSync(join(f.root,'notas'))
  const {file:saved}=await f.call('draft.saveUntitled',f.scope,{...save,filePath:'notas/nota.txt'})
  assert.deepEqual(saved,{kind:'file',target:f.scope,path:'notas/nota.txt'})
  assert.equal(readFileSync(join(f.root,'notas','nota.txt'),'utf8'),stored.content)
  const state=await f.call('tabs.read',f.scope) as TabStrip
  assert.equal(state.revision,opened.revision+1)
  assert.deepEqual(state.tabs,[...original.tabs,saved])
  assert.equal(state.selected,tabKey(saved as TabStrip['tabs'][number]))
  assert.deepEqual((await f.call('draft.list',f.scope)).untitled,[])
  await assert.rejects(f.call('draft.read',f.scope,{path}))
  const temporary:UntitledTab={...file,id:crypto.randomUUID()}
  const next=await f.call('tabs.save',f.scope,{revision:state.revision,tabs:[...state.tabs,temporary],selected:tabKey(temporary)}) as TabStrip
  const tempPath=untitledDraftPath(temporary.id)
  const temp=await f.call('draft.read',f.scope,{path:tempPath})
  const edited=await f.call('draft.put',f.scope,{path:tempPath,revision:temp.revision,base:temp.base,content:'descartar'})
  const empty=await f.call('draft.put',f.scope,{path:tempPath,revision:edited.revision,base:edited.base,content:''})
  assert.equal(empty.dirty,false)
  await f.call('draft.put',f.scope,{path:tempPath,revision:empty.revision,base:empty.base,content:'descartar novamente'})
  await f.call('tabs.save',f.scope,{revision:next.revision,tabs:state.tabs,selected:state.selected})
  assert.deepEqual((await f.call('draft.list',f.scope)).untitled,[])
  await assert.rejects(f.call('draft.read',f.scope,{path:tempPath}))
  assert.deepEqual(readdirSync(f.root).sort(),[...before,'existente.txt','notas'].sort())
})

type EditorFixture = Awaited<ReturnType<typeof fixture>>
type EditorTransport = (request:Command,dispatch:()=>Promise<Data>)=>Promise<Data>

function barrier() {
  let resolve!:()=>void
  const promise=new Promise<void>(finish=>{resolve=finish})
  return {promise,resolve}
}

function installEditorTransport(t:TestContext,f:EditorFixture,intercept:EditorTransport) {
  const original = Object.getOwnPropertyDescriptor(globalThis,'window')
  Object.defineProperty(globalThis,'window',{configurable:true,value:{
    mirai:{command:(request:Command)=>intercept(request,()=>dispatch(f.store,request))},
  }})
  t.after(()=>{
    if (original) Object.defineProperty(globalThis,'window',original)
    else Reflect.deleteProperty(globalThis,'window')
  })
}

function editorFor(t:TestContext,f:EditorFixture,path:string,intercept:EditorTransport=(_request,dispatch)=>dispatch()) {
  installEditorTransport(t,f,intercept)
  return new FileDraftEditor({kind:'file',target:f.scope,path})
}

test('PACK-045 Conflito mantém texto local e versão do disco',async t=>{
  const f=await fixture(t), path='nota.txt', disk=join(f.root,path)
  writeFileSync(disk,'versão original')
  const editor=editorFor(t,f,path)
  await editor.refresh()
  const base=editor.snapshot().draft?.base
  await editor.edit('edição local')
  writeFileSync(disk,'gravação externa')
  await editor.refresh()
  const inspected=editor.snapshot().draft
  assert.deepEqual([inspected?.content,inspected?.saved,inspected?.base,inspected?.dirty,inspected?.conflict],
    ['edição local','gravação externa',base,true,true])
  await editor.save()
  assert.equal(readFileSync(disk,'utf8'),'gravação externa')
  const persisted=await f.call('draft.read',f.scope,{path})
  assert.deepEqual([persisted.content,persisted.saved,persisted.base,persisted.dirty,persisted.conflict],
    ['edição local','gravação externa',base,true,true])
  assert.equal(editor.snapshot().draft?.content,'edição local')
  assert.equal(editor.snapshot().draft?.conflict,true)
})

test('Only an explicit decision can replace the disk version that caused the conflict',async t=>{
  const f=await fixture(t),path='overwrite.txt',disk=join(f.root,path)
  writeFileSync(disk,'original')
  const editor=editorFor(t,f,path)
  await editor.refresh()
  writeFileSync(disk,'clean refresh')
  await editor.refresh()
  assert.equal(editor.snapshot().draft?.content,'clean refresh')
  await editor.edit('local')
  writeFileSync(disk,'external')
  await editor.refresh()
  assert.equal(editor.snapshot().conflictBase,undefined)
  await editor.save()
  const base=editor.snapshot().conflictBase
  assert.ok(base)
  assert.equal(readFileSync(disk,'utf8'),'external')
  writeFileSync(disk,'external again')
  await editor.save(base)
  assert.equal(readFileSync(disk,'utf8'),'external again')
  assert.equal(editor.snapshot().draft?.content,'local')
  assert.notEqual(editor.snapshot().draft?.diskBase,base)
  await editor.save()
  const reviewed=editor.snapshot().conflictBase
  assert.ok(reviewed&&reviewed!==base)
  await editor.save(reviewed)
  assert.equal(readFileSync(disk,'utf8'),'local')
  assert.equal(editor.snapshot().draft?.dirty,false)
  assert.equal(editor.snapshot().conflictBase,undefined)
})

test('A disk write missed by the watcher still requires a decision, even across draft revisions',async t=>{
  const f=await fixture(t),path='race.txt',disk=join(f.root,path)
  writeFileSync(disk,'initial')
  const editor=editorFor(t,f,path)
  await editor.refresh()
  await editor.edit('local')
  writeFileSync(disk,'changed')
  await editor.save()
  const {conflictBase,draft}=editor.snapshot()
  assert.ok(conflictBase&&draft)
  await f.call('draft.put',f.scope,{path,revision:draft.revision,base:draft.base,content:'another window'})
  await editor.save(conflictBase)
  assert.equal(readFileSync(disk,'utf8'),'changed')
  assert.equal((await f.call('draft.read',f.scope,{path})).content,'another window')
  assert.equal(editor.snapshot().draft?.content,'local')
})

test('PACK-046 Resposta antiga não reverte versão atual',async t=>{
  const f=await fixture(t), path='nota.txt', disk=join(f.root,path)
  writeFileSync(disk,'antiga')
  const captured=barrier(), release=barrier()
  let first=true
  const editor=editorFor(t,f,path,async(request,send)=>{
    const result=await send()
    if(request.action==='draft.read' && first) {
      first=false
      assert.equal(result.saved,'antiga')
      captured.resolve()
      await release.promise
    }
    return result
  })
  const outdated=editor.refresh()
  await captured.promise
  writeFileSync(disk,'atual')
  await editor.refresh()
  assert.deepEqual([editor.snapshot().draft?.content,editor.snapshot().draft?.saved],['atual','atual'])
  await editor.edit('edição após a leitura atual')
  release.resolve()
  await outdated
  const inspected=editor.snapshot().draft
  assert.deepEqual([inspected?.content,inspected?.saved,inspected?.dirty,inspected?.conflict],
    ['edição após a leitura atual','atual',true,false])
})

test('PACK edição durante salvamento fica no rascunho seguinte',async t=>{
  const f=await fixture(t), path='nota.txt', disk=join(f.root,path)
  writeFileSync(disk,'original')
  const started=barrier(),release=barrier()
  const editor=editorFor(t,f,path,async(request,send)=>{
    if(request.action==='draft.save') { started.resolve(); await release.promise }
    return send()
  })
  await editor.refresh()
  await editor.edit('primeira revisão')
  const saving=editor.save()
  await started.promise
  const editing=editor.edit('segunda revisão durante o salvamento')
  release.resolve()
  await Promise.all([saving,editing])
  assert.equal(readFileSync(disk,'utf8'),'primeira revisão')
  const next=editor.snapshot().draft
  assert.deepEqual([next?.content,next?.saved,next?.dirty,next?.conflict],
    ['segunda revisão durante o salvamento','primeira revisão',true,false])
  assert.equal((await f.call('draft.read',f.scope,{path})).content,next?.content)
  await editor.save()
  assert.equal(readFileSync(disk,'utf8'),'segunda revisão durante o salvamento')
  assert.equal((await f.call('draft.read',f.scope,{path})).dirty,false)
})

test('PACK salvamento revalida o disco após preparar a gravação atômica',async t=>{
  const f=await fixture(t),path='nota.txt',disk=join(f.root,path)
  writeFileSync(disk,'original')
  const editor=editorFor(t,f,path)
  await editor.refresh()
  await editor.edit('edição local')
  const open=fs.open
  const intercepted=t.mock.method(fs,'open',async (...args:Parameters<typeof open>)=>{
    const handle=await open(...args)
    if(typeof args[0]==='string' && basename(args[0]).startsWith('.mirai-write-')) {
      const replacement=join(f.root,'externa.tmp')
      writeFileSync(replacement,'gravação concorrente')
      renameSync(replacement,disk)
    }
    return handle
  })
  syncBuiltinESMExports()
  t.after(()=>{intercepted.mock.restore();syncBuiltinESMExports()})
  await editor.save()
  assert.equal(readFileSync(disk,'utf8'),'gravação concorrente')
  assert.equal(editor.snapshot().draft?.conflict,true)
  assert.equal((await f.call('draft.read',f.scope,{path})).content,'edição local')
})

test('files.read recusa arquivo grande demais para o editor', async t => {
  const f = await fixture(t)
  writeFileSync(join(f.root, 'grande.csv'), Buffer.alloc(51 * 2 ** 20, 'a'))
  await assert.rejects(f.call('files.read', f.scope, { path: 'grande.csv' }), /grande demais/)
})

test('PACK-048 Texto UTF-8 desconhecido continua editável',async t=>{
  const f=await fixture(t),path='notas.formato-local',disk=join(f.root,path)
  writeFileSync(disk,'anotações em UTF-8 — ação')
  assert.deepEqual(viewsOf(path),['code'])
  const editor=editorFor(t,f,path)
  await editor.refresh()
  assert.equal(editor.snapshot().draft?.content,'anotações em UTF-8 — ação')
  assert.equal(editor.snapshot().error,undefined)
  await editor.edit('versão editada ✓')
  await editor.save()
  assert.equal(readFileSync(disk,'utf8'),'versão editada ✓')
})

test('PACK-049 Falta de acesso não é formato incompatível',async t=>{
  const f=await fixture(t),path='privado.zip'
  const {path:canonical}=await f.call('files.list',f.scope)
  const disk=join(String(canonical),path)
  writeFileSync(disk,Buffer.from([0xff,0x00]))
  const open=fs.open
  const intercepted=t.mock.method(fs,'open',async (...args:Parameters<typeof open>)=>{
    if(args[0]===disk)throw Object.assign(Error('EACCES: permission denied'),{code:'EACCES'})
    return open(...args)
  })
  syncBuiltinESMExports()
  t.after(()=>{intercepted.mock.restore();syncBuiltinESMExports()})
  const editor=editorFor(t,f,path)
  await editor.refresh()
  assert.equal(editor.snapshot().draft,undefined)
  const error=editor.snapshot().error
  assert.ok(error instanceof ApplicationError)
  assert.equal(error.issue.code,'draftStorageDenied')
  assert.doesNotMatch(error.message,/permission denied|privado.zip/i)
  await assert.rejects(f.call('files.read',f.scope,{path}),{code:'EACCES',message:/permission denied/i})
  await assert.rejects(f.call('files.read',f.scope,{path:'ausente.zip'}),{code:'ENOENT'})
})

test('link absoluto do chat abre um arquivo de Rascunhos apenas dentro da atividade',async t=>{
  const f=await fixture(t)
  const path='diagramas mermaid.md'
  const absolute=join(f.root,path)
  writeFileSync(absolute,'# Diagramas')
  const link=(href:string)=>f.call('files.resolveLink',f.session,{href})
  for(const href of [absolute,encodeURI(absolute.replaceAll('\\','/'))+'#L1',encodeURIComponent(absolute)]) {
    assert.deepEqual(await link(href),{kind:'file',path,target:f.scope})
  }
  await assert.rejects(link(join(f.root,'..',path)),error=>
    error instanceof ApplicationError && error.issue.code==='fileOutsideTheActivity')
})

test('PACK binário sem leitor tem classificação própria e pode abrir por link',async t=>{
  const f=await fixture(t)
  const examples=[['invalido.zip',Buffer.from([0x50,0x4b,0xff])],['nulo.formato-local',Buffer.from([0x41,0x00])]] as const
  for(const [path,bytes] of examples) {
    writeFileSync(join(f.root,path),bytes)
    await assert.rejects(f.call('draft.read',f.scope,{path}),error=>
      error instanceof ApplicationError && error.issue.code==='binaryFile')
    assert.deepEqual(await f.call('files.resolveLink',f.session,{href:path}),{kind:'file',path,target:f.scope})
  }
})

test('linguagem do editor pelo nome, extensão ou #!', () => {
  assert.equal(languageOf('src/App.tsx'), 'tsx')
  assert.equal(languageOf('a/b/script.py'), 'python')
  assert.equal(languageOf('config.yml'), 'yaml')
  assert.equal(languageOf('Dockerfile'), 'docker')
  assert.equal(languageOf('.env.local'), 'dotenv')
  assert.equal(languageOf('include/x.hpp'), 'cpp')
  assert.equal(languageOf('tsconfig.json'), 'jsonc')
  assert.equal(languageOf('bin/run', '#!/usr/bin/env python3'), 'python')
  assert.equal(languageOf('bin/run', '#!/bin/bash'), 'shellscript')
  assert.equal(languageOf('LICENSE'), 'plaintext')
})

test('Markdown editado mantém as quebras e a indentação de fora do trecho alterado', () => {
  assert.equal(keepLayout('Um texto\nque quebra\nem linhas.', 'Um texto que quebra em várias linhas.'), 'Um texto\nque quebra\nem várias linhas.')
  assert.equal(keepLayout('1. Instale o Git\n   e autentique.', '1. Instale o Git\n e autentique já.'), '1. Instale o Git\n   e autentique já.')
  // A hard break the person typed is kept.
  assert.equal(keepLayout('linha um linha dois', 'linha um  \nlinha dois'), 'linha um  \nlinha dois')
  // A merge that would start a line with block syntax gives the serialized text instead.
  assert.equal(keepLayout('a\nb', 'a - b'), 'a - b')
})

test('front matter fica de fora do documento renderizado', () => {
  assert.deepEqual(splitFrontMatter('---\ntitle: x\n---\n# Oi\n'), { front: '---\ntitle: x\n---\n', body: '# Oi\n' })
  assert.deepEqual(splitFrontMatter('# Sem\n---\n'), { front: '', body: '# Sem\n---\n' })
})

test('data.query consulta CSV, JSON e Parquet como a tabela data', async t => {
  const f = await fixture(t)
  writeFileSync(join(f.root, 'vendas.csv'), 'id,nome,valor\n1,Ana,10.5\n2,Bruno,20\n3,Carla,7\n')
  const csv = await f.call('data.query', f.scope, { path: 'vendas.csv', sql: 'SELECT nome, valor FROM data WHERE valor > 8 ORDER BY valor DESC', schema: true })
  assert.deepEqual(csv.columns, [{ name: 'nome', type: 'VARCHAR' }, { name: 'valor', type: 'DOUBLE' }])
  assert.deepEqual(csv.rows, [['Bruno', 20], ['Ana', 10.5]])
  assert.equal(csv.more, false)
  assert.deepEqual((csv.schema as { name: string }[]).map(c => c.name), ['id', 'nome', 'valor'])
  writeFileSync(join(f.root, 'itens.json'), '[{"a":1,"b":{"c":"x"}},{"a":2,"b":{"c":"y"}}]')
  assert.deepEqual((await f.call('data.query', f.scope, { path: 'itens.json', sql: 'SELECT a, b.c FROM data' })).rows, [['1', 'x'], ['2', 'y']])
  // A Parquet file written by DuckDB itself, read back through the view.
  const { DuckDBInstance } = await import('@duckdb/node-api')
  const connection = await (await DuckDBInstance.create(':memory:')).connect()
  await connection.run(`COPY (SELECT range AS n FROM range(5000)) TO '${join(f.root, 'n.parquet')}'`)
  const parquet = await f.call('data.query', f.scope, { path: 'n.parquet', sql: 'SELECT * FROM data', limit: 100 })
  assert.equal((parquet.rows as unknown[]).length, 100)
  assert.equal(parquet.more, true)
})

test('data.query não lê outros arquivos do disco nem aceita formato sem leitor', async t => {
  const f = await fixture(t)
  writeFileSync(join(f.root, 'a.csv'), 'x\n1\n')
  writeFileSync(join(f.root, 'segredo.csv'), 'senha\n123\n')
  await assert.rejects(f.call('data.query', f.scope, { path: 'a.csv', sql: `SELECT * FROM read_csv_auto('${join(f.root, 'segredo.csv')}')` }), error=>error instanceof ApplicationError&&error.issue.code==='queryAccessDenied')
  await assert.rejects(f.call('data.query', f.scope, { path: 'a.csv', sql: 'SET enable_external_access=true' }))
  await assert.rejects(f.call('data.query', f.scope, { path: 'notas.txt', sql: 'SELECT 1' }), /Formato sem consulta/)
  await assert.rejects(f.call('data.query', f.scope, { path: '../fora.csv', sql: 'SELECT 1' }), /fora da área/)
})

test('imagens abrem pelo files.readBinary e HTML tem visualização opcional', async t => {
  const f = await fixture(t)
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
  writeFileSync(join(f.root, 'foto.png'), png)
  const read = await f.call('files.readBinary', f.scope, { path: 'foto.png' })
  assert.equal(Buffer.from(String(read.base64), 'base64').toString('hex'), png.toString('hex'))
  assert.equal(read.size, png.length)
  await assert.rejects(f.call('files.read', f.scope, { path: 'foto.png' }))
  assert.deepEqual(viewsOf('a/foto.JPG'), ['image'])
  assert.deepEqual(viewsOf('icone.svg'), ['image', 'code'])
  assert.deepEqual(viewsOf('pagina.html'), ['code', 'preview'])
  assert.equal(imageType('x.jpeg'), 'image/jpeg')
  assert.equal(relativePath('docs/guia/README.md', '../img/a b.png'), 'docs/img/a b.png')
  assert.equal(relativePath('README.md', './docs/a.png?raw=1'), 'docs/a.png')
  assert.equal(relativePath('README.md', '../fora.png'), undefined)
  assert.equal(relativePath('README.md', 'https://x/a.png'), undefined)
})

test('menções aparecem curtas no campo e voltam completas ao enviar', () => {
  const mentions = new Map<string, string>()
  const full = 'veja @worktrees/api-1/src/Probe.cs e @notas.md, @"docs/meu guia.md" e @worktrees/web-2/src/Probe.cs'
  const short = shorten(full, mentions)
  assert.equal(short, 'veja @Probe.cs e @notas.md, @"meu guia.md" e @src/Probe.cs')
  assert.equal(expand(short, mentions), full)
  // A mention edited by hand is no longer one and goes as typed.
  assert.equal(expand('@Probe.c', mentions), '@Probe.c')
  assert.deepEqual(mentionParts(short, m => mentions.has(m)).filter(p => p.mention).map(p => p.text), ['@Probe.cs', '@"meu guia.md"', '@src/Probe.cs'])
  assert.equal(mentionName('@"docs/meu guia.md"'), '@meu guia.md')
  assert.equal(mentionName('@worktrees/x/src/'), '@src')
})

test('DIFF-04 patch parcial preserva os intervalos omitidos nos dois modos', () => {
  const patch = [
    { oldStart: 4, newStart: 4, lines: [' igual', '-antiga', '+nova', '+extra'] },
    { oldStart: 12, newStart: 13, lines: [' ⋯', '--- conteúdo', '+++ conteúdo'] },
  ]
  const git = parseGitPatch(['diff --git a/a b/a', '--- a/a', '+++ b/a', '@@ -4,2 +4,3 @@', ...patch[0].lines,
    '@@ -12,2 +13,2 @@', ...patch[1].lines, 'diff --git a/b b/b', '@@ -1 +1 @@', '-A', '+B', ''].join('\n'))
  const chat = toolDiff({ name: 'Edit', input: {file_path:'a'}, patch })!
  const unknown=toolDiff({name:'MultiEdit',input:{edits:[{old_string:'a',new_string:'b'},{old_string:'c',new_string:'d'}]}})!
  function sequence(blocks:typeof chat.blocks,mode:'unified'|'split'){
    return projectPatch(blocks,mode).map(row=>row.kind==='line'
      ? row.cells.map(cell=>cell && [cell.kind,cell.oldNumber??null,cell.newNumber??null,cell.text])
      : [row.kind,row.text])
  }
  const gap=(text:string)=>['gap',text]
  const meta=(text:string)=>['meta',text]
  const old=(n:number|null,text:string)=>['-',n,null,text]
  const added=(n:number|null,text:string)=>['+',null,n,text]
  const context=(old:number|null,now:number|null,text:string)=>[' ',old,now,text]
  for(const mode of ['unified','split'] as const){
    const split=mode==='split'
    const unchanged=(a:number,b:number,text:string)=>split
      ? [context(a,null,text),context(null,b,text)] : [context(a,b,text)]
    const changed=(a:number|null,b:number|null,before:string,after:string)=>split
      ? [[old(a,before),added(b,after)]] : [[old(a,before)],[added(b,after)]]
    const firstFile=[
      gap('3 linhas omitidas'),unchanged(4,4,'igual'),...changed(5,5,'antiga','nova'),
      split ? [null,added(6,'extra')] : [added(6,'extra')],
      gap('6 linhas omitidas'),unchanged(12,13,'⋯'),...changed(13,14,'-- conteúdo','++ conteúdo'),
    ]
    assert.deepEqual(sequence(chat.blocks,mode),firstFile)
    assert.deepEqual(sequence(git,mode),[
      meta('diff --git a/a b/a'),meta('--- a/a'),meta('+++ b/a'),...firstFile,
      meta('diff --git a/b b/b'),...changed(1,1,'A','B'),
    ])
    assert.deepEqual(sequence(unknown.blocks,mode),[
      meta('Trecho sem posição informada'),...changed(null,null,'a','b'),
      gap('Intervalo omitido'),...changed(null,null,'c','d'),
    ])
  }
})

test('DIFF-01 escrita completa no cartão preserva edição esparsa e mudança só na quebra final',()=>{
  const original=Array.from({length:4000},(_,n)=>'linha '+n).join('\n')+'\n'
  const modified=original.replace('linha 20\n','mudança 20\n').replace('linha 3900\n','mudança 3900\n')
  const card=toolDiff({name:'mirai_file',before:original,input:{operation:'write',path:'notas',content:modified}})!
  assert.deepEqual([card.added,card.removed],[2,2])
  for(const mode of ['unified','split'] as const){
    const rows=projectPatch(card.blocks,mode)
    assert.deepEqual(rows.flatMap(r=>r.kind==='gap'?[r.text]:[]),['17 linhas omitidas','3873 linhas omitidas','96 linhas omitidas'])
    const cells=rows.flatMap(r=>r.kind==='line'?r.cells:[]).filter(c=>c?.kind==='+')
    assert.deepEqual(cells.map(c=>[c?.newNumber,c?.text]),[[21,'mudança 20'],[3901,'mudança 3900']])
  }
  const eol=toolDiff({name:'Write',before:'nota',input:{content:'nota\n'}})!
  const lines=projectPatch(eol.blocks,'unified').flatMap(r=>r.kind==='line'?r.cells:[])
  assert.deepEqual(lines.map(c=>[c?.kind,c?.text,!!c?.noNewline]),[['-','nota',true],['+','nota',false]])
})

test('O resolvedor distingue editor, árvore, terminal e condições opostas',async()=>{
  const {overlaps,platformKey}=await import('../../ui/src/settings/keymap')
  const base={id:'x',scope:'file' as const,label:'',defaultKey:'Ctrl+S'}
  assert.equal(overlaps(base,{...base,scope:'monaco'}),true)
  assert.equal(overlaps(base,{...base,scope:'tree'}),false)
  assert.equal(overlaps({...base,scope:'native'},{...base,scope:'terminal'}),false)
  assert.equal(overlaps({...base,scope:'monaco',when:'editorFocus && readOnly'},{...base,scope:'monaco',when:'!readOnly && editorFocus'}),false)
  assert.equal(platformKey('shift+ctrl+k ctrl+left'),'Ctrl+Shift+K Ctrl+Left')
  assert.equal(platformKey(''),'')
})

import {readConfig,editConfig} from '../../../packages/contracts/src/jsonc'
import {mergeSettings,mergeRules} from '../../../packages/contracts/src/merge'
import {invalidSetting,preferenceCatalog,defaults} from '../../../packages/contracts/src/catalog'
import {replaceProfileFile} from '../../desktop/src/profileFiles'
test('VSC-03 AC-05 Concurrent edits',()=>{
 const src='{\r\n  // manual\r\n  "x": [ 1, 2 ],\r\n  "editor.fontSize": 13,\r\n}'
 assert.equal(editConfig(src,['editor.fontSize'],18),src.replace('13','18'))
 assert.throws(()=>readConfig('{\n "foo": }'),/2:/)
})
test('VSC-03 AC-02 Concurrent edits',()=>{
 const merged=mergeSettings({a:1,b:1},{a:2,b:1},{a:1,b:3})
 assert.deepEqual(merged.value,{a:2,b:3})
 assert.deepEqual(merged.conflicts,[])
 assert.deepEqual(mergeSettings({a:1},{a:2},{a:3}).conflicts,['a'])
 const a={command:'a',key:'f7'},b={command:'b',key:'f8'}
 assert.deepEqual(mergeRules([], [a], [b]),{value:[b,a],conflicts:[]})
 assert.deepEqual(mergeRules([a,b],[{...a,key:'f9'},b],[a,{...b,key:'f10'}]),{value:[{...a,key:'f9'},{...b,key:'f10'}],conflicts:[]})
 assert.deepEqual(mergeRules([a,b],[b],[a,{...b,key:'f10'}]),{value:[{...b,key:'f10'}],conflicts:[]})
 const deleted=mergeRules([a,b],[],[a,{...b,key:'f10'}])
 assert.deepEqual(deleted.conflicts,[{id:'rules:1:2',before:[b],local:[],disk:[{...b,key:'f10'}]}])
 assert.deepEqual(mergeRules([a,b],[],[a,{...b,key:'f10'}],{'rules:1:2':false}),{value:[{...b,key:'f10'}],conflicts:[]})
 const document='[\n '+JSON.stringify(a)+',\n // retained\n '+JSON.stringify(b)+'\n]'
 const deletion=editConfig(document,[0],undefined)
 assert.match(deletion,/retained/)
 assert.deepEqual(readConfig(deletion,true),[b])
 const c={command:'c',key:'f6'}
 assert.deepEqual(mergeRules([a,b,c],[b,a,c],[a,c,b]).conflicts.map(item=>item.id),['rules:order'])
 const divergent=mergeRules([a,b],[{...a,key:'f9'},{...b,key:'f10'}],[{...a,key:'f11'},{...b,key:'f12'}])
 assert.deepEqual(divergent.conflicts.map(item=>item.id),['rules:0:1','rules:1:2'])
 assert.deepEqual(mergeRules([a,b],[{...a,key:'f9'},{...b,key:'f10'}],[{...a,key:'f11'},{...b,key:'f12'}],{'rules:0:1':true,'rules:1:2':false}).value,[{...a,key:'f9'},{...b,key:'f12'}])

})
test('CATALOG-PREF recognizes defaults and validates supported values',()=>{
 for(const [key,definition] of Object.entries(preferenceCatalog)){
  assert.deepEqual(defaults[key as keyof typeof defaults],definition.defaultValue)
  assert.equal(invalidSetting({[key]:definition.defaultValue}),undefined)
  assert.ok(definition.title.en&&definition.title['pt-BR']&&definition.description.en&&definition.description['pt-BR'])
 }
 assert.equal(invalidSetting({'mirai.locale':'invalid'}),'mirai.locale')
 assert.equal(invalidSetting({'mirai.colors':{accent:'invalid'}}),'mirai.colors')
 assert.equal(invalidSetting({'mirai.colors':{accent:'#AABBCC'},'[markdown]':{'custom.extension':true}}),undefined)
 assert.equal(invalidSetting({'editor.fontSize':65}),'editor.fontSize')
 assert.equal(invalidSetting({'terminal.integrated.fontSize':8}),undefined)
})
test('settings validate known properties and preserve extensions',()=>{
 assert.equal(invalidSetting({'editor.fontSize':'13'}),'editor.fontSize')
 assert.equal(invalidSetting({'editor.fontSize':13,'[markdown]':{}}),undefined)
})
test('profile write rejects stale revision without replacing user text',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'mirai-settings-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const file=join(dir,'settings.json')
 await replaceProfileFile(file,null,'{}')
 await assert.rejects(replaceProfileFile(file,'old','new'),/revision/)
 assert.equal(readFileSync(file,'utf8'),'{}')
})

import {Preferences} from '../../desktop/src/preferences'
function profileFixture(t:TestContext){
 const dir=mkdtempSync(join(tmpdir(),'mirai-profile-'))
 const p=new Preferences(dir,()=>{})
 t.after(()=>{p.close();rmSync(dir,{recursive:true,force:true})})
 return {dir,p}
}
test('Fechamento · recusa de preferência em curso impede apenas a saída que aguardava essa gravação',async t=>{
 const {p}=profileFixture(t)
 await p.open('{}','[]')
 const save=p.save('settings','{}','invalid json')
 const closing=p.drain()
 await Promise.all([assert.rejects(save),assert.rejects(closing)])
 await p.drain()
 await p.save('settings','{}','{"editor.fontSize":16}')
 await p.drain()
})
test('profile pair rolls back a settings write when keybinding write fails',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'mirai-pair-'))
 const p=new Preferences(dir,()=>{},async(path,base,next)=>{
  if(path.endsWith('keybindings.json')&&next.includes('fail'))throw Error('write failed')
  return replaceProfileFile(path,base,next)
 })
 t.after(()=>{p.close();rmSync(dir,{recursive:true,force:true})})
 const original={settings:'{"editor.fontSize":18}',keys:'[]'}
 await p.open(original.settings,original.keys)
 await assert.rejects(p.savePair(original,{settings:'{"editor.fontSize":20}',keys:'[{"key":"f7","command":"fail"}]'}),/write failed/)
 assert.deepEqual(await p.open('{}','[]'),original)
})
test('profile migration preserves both initial files on retry',async t=>{
 const {p}=profileFixture(t)
 await p.open('{"editor.fontSize":16}','[{"key":"ctrl+b","command":"x"}]')
 assert.deepEqual(await p.open('{}','[]'),{settings:'{"editor.fontSize":16}',keys:'[{"key":"ctrl+b","command":"x"}]'})
})
test('profile merges unrelated disk changes',async t=>{
 const {p,dir}=profileFixture(t)
 await p.open('{}','[]')
 writeFileSync(join(dir,'settings.json'),'{"editor.fontSize":18}')
 const result=await p.save('settings','{}','{"editor.wordWrap":"on"}')
 assert.deepEqual(JSON.parse(result.text),{'editor.fontSize':18,'editor.wordWrap':'on'})
})
test('Guia · uma tentativa de ampliar o acesso não substitui a restrição gravada em paralelo',async t=>{
 const {p,dir}=profileFixture(t)
 await p.open('{}','[]')
 const field='mirai.sessions.accessMode',path=join(dir,'settings.json')
 const disk=JSON.stringify({[field]:'ask-for-approval'})
 const requested=JSON.stringify({[field]:'full-access'})
 writeFileSync(path,disk)
 const result=await p.save('settings','{}',requested)
 assert.deepEqual(result.conflicts,[field])
 assert.equal(readFileSync(path,'utf8'),disk)
 assert.equal(confirmedPreference(result.text,'{}',requested,field),false)
})
test('profile conflicting edits keep disk untouched',async t=>{
 const {p,dir}=profileFixture(t)
 await p.open('{}','[]')
 writeFileSync(join(dir,'settings.json'),'{"editor.fontSize":18}')
 const r=await p.save('settings','{}','{"editor.fontSize":14}')
 assert.deepEqual(r.conflicts,['editor.fontSize'])
 assert.equal(readFileSync(join(dir,'settings.json'),'utf8'),r.text)
})
test('profile merges independent keybinding changes in file order',async t=>{
 const {p,dir}=profileFixture(t)
 const base='[{"command":"a","key":"x"},{"command":"b","key":"y"}]'
 await p.open('{}',base)
 writeFileSync(join(dir,'keybindings.json'),base.replace('"x"','"w"'))
 const r=await p.save('keys',base,base.replace('"y"','"z"'))
 assert.deepEqual(JSON.parse(r.text),[{command:'a',key:'w'},{command:'b',key:'z'}])
})
test('profile merges independent inserted rules and preserves comments',async t=>{
 const {p,dir}=profileFixture(t)
 const base='[\n  // keep this rule\n  {"command":"a","key":"x","extension":true}\n]'
 await p.open('{}',base)
 const path=join(dir,'keybindings.json')
 const disk=editConfig(base,[-1],{command:'b',key:'z'})
 writeFileSync(path,disk)
 const next=editConfig(base,[-1],{command:'c',key:'w'})
 const result=await p.save('keys',base,next)
 assert.deepEqual(result.conflicts,[])
 assert.deepEqual(readConfig(result.text,true),[{command:'a',key:'x',extension:true},{command:'b',key:'z'},{command:'c',key:'w'}])
 assert.match(result.text,/keep this rule/)
 assert.equal(readFileSync(path,'utf8'),result.text)
})
import {findPreferences} from '../../../packages/contracts/src/catalog'
test('preference search by key and localized title',()=>{
 assert.deepEqual(findPreferences('EDITOR.FONTSIZE'),['editor.fontSize'])
 assert.deepEqual(findPreferences('workbench.iconTheme'),[])
 assert.deepEqual(findPreferences('workbench.colorCustomizations'),[])
 assert.ok(findPreferences('tamanho da fonte').includes('terminal.integrated.fontSize'))
})
test('restore removes only selected override',()=>{
 assert.deepEqual(readConfig(editConfig('{"editor.fontSize":14,"other":5}',["editor.fontSize"],undefined)),{other:5})
})
import {validShortcut,assignmentId,normalizeKey,presentAssignments,primaryAssignment,resolveKeys} from '../../../packages/contracts/src/bindings'
import {conditionKeys,conditionsOverlap,matchesWhen} from '../../../packages/contracts/src/when'
const shared=[{key:'ctrl+b',command:'global'},{key:'ctrl+b',command:'bold',when:'markdownFocus'}]
function resolve(rules:typeof shared,keys='ctrl+b',base:typeof shared=[]){
 return resolveKeys(base,rules,keys,{markdownFocus:true},new Set(['global','bold']))
}
test('VSC-06 AC-01 Keyboard rules',()=>{
 assert.equal(resolve(shared).rule?.command,'bold')
 assert.equal(resolve(shared.toReversed()).rule?.command,'global')
})
test('VSC-06 AC-03 Keyboard rules',()=>{
 assert.equal(resolve([{key:'ctrl+b',command:'-bold'}],'ctrl+b',shared).rule?.command,'global')
 const updated=[...shared,{key:'f7',command:'bold'}]
 assert.equal(resolveKeys(updated,[{key:'',command:'-bold'}],'f7',{markdownFocus:true},new Set(['bold','global'])).rule,undefined)
})
test('VSC-06 AC-04 Keyboard rules',()=>{
 assert.equal(resolve([...shared,{command:'unknown',key:'ctrl+b'},{command:'global',key:'ctrl+b',when:'!unknown'}]).rule?.command,'bold')
})
test('VSC-06 AC-05 Keyboard rules',()=>{
 const prefix=resolve([...shared,{key:'ctrl+b x',command:'global'}])
 assert.equal(prefix.pending,true)
 assert.equal(prefix.rule,undefined,'O prefixo não deve disparar o comando antes da segunda tecla')
})
test('VSC-06 AC-06 Keyboard rules',()=>{
 const rule={command:'global',key:'ctrl+b x',args:{n:42}}
 assert.deepEqual(resolve([rule],'ctrl+b x').rule,rule)
})
test('VSC-06 AC-07 Keyboard rules',async()=>{
 const {possibleShortcutFocus}=await import('../../ui/src/settings/keymap')
 const ctx={editorTextFocus:true,editorReadonly:false,editorLangId:'sql'}
 assert.ok(matchesWhen('editorTextFocus && (!editorReadonly || editorLangId == markdown) && editorLangId != javascript',ctx))
 assert.ok(!matchesWhen('!editorTextFocus || editorLangId == markdown',ctx))
 assert.ok(!matchesWhen('!extensionMissing || editorTextFocus',ctx))
 assert.equal(conditionsOverlap('editorTextFocus && !editorReadonly','editorReadonly'),false)
 assert.equal(conditionsOverlap('mirai.scope.app','terminalFocus',possibleShortcutFocus),false)
 assert.equal(conditionsOverlap('editorTextFocus','editorTextFocus && editorLangId == sql'),true)
})
import {ChordState} from '../../../packages/contracts/src/chords'
test('COMMAND-CATALOG groups alternative technical IDs and contextual defaults',async ()=>{
 const {appBindings,baseRules,commandId,describeBinding}=await import('../../ui/src/settings/keymap')
 const previous=Object.getOwnPropertyDescriptor(globalThis,'navigator')
 try{
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{platform:'Linux'}})
  const rows=appBindings()
  assert.equal(commandId('app.tabNextNeighbor'),commandId('app.tabNext'))
  assert.equal(commandId('tree.menu.2'),commandId('tree.menu'))
  assert.equal(commandId('monaco:editor.action.formatDocument:Ctrl+K:'),'editor.action.formatDocument')
  assert.equal(commandId('markdown:bold.Ctrl+B'),'mirai.markdown.bold')
  assert.equal(describeBinding(rows.find(row=>row.id==='tree.copy')!).category,'files')
  const defaults=baseRules(rows)
  assert.equal(defaults.filter(rule=>rule.command==='workbench.action.nextEditor').length,2)
  assert.equal(normalizeKey('shift+ctrl+k CTRL+ArrowLeft'),'ctrl+shift+k ctrl+left')
  assert.deepEqual(conditionKeys('editorTextFocus && (!editorReadonly || editorLangId == markdown)'),['editorTextFocus','editorReadonly','editorLangId'])
  assert.equal(conditionKeys('editorTextFocus && ('),undefined)
 }finally{if(previous)Object.defineProperty(globalThis,'navigator',previous)}
})
test('RULE-PRESENTATION separates main selection and visual order from execution',async t=>{
 const {p}=profileFixture(t)
 const a={command:'a',key:'f7'},b={command:'a',key:'f8'}
 const meta={order:[assignmentId(b),assignmentId(a)],primary:assignmentId(a),disabled:[{command:'a',key:'f9'}]}
 const items=presentAssignments([a,b],meta)
 assert.deepEqual(items.map(item=>[item.rule.key,item.disabled]),[['f8',false],['f7',false],['f9',true]])
 assert.equal(primaryAssignment(items,meta)?.rule.key,'f7')
 const contextual=[{...a,when:'editorTextFocus'},{...b,when:'terminalFocus'}],selected={primary:assignmentId(contextual[0])}
 assert.equal(primaryAssignment(presentAssignments(contextual,selected),selected,{editorTextFocus:false,terminalFocus:true})?.rule.key,'f8')
 assert.equal(primaryAssignment(presentAssignments(contextual,selected),selected,{editorTextFocus:true,terminalFocus:false})?.rule.key,'f7')
 assert.equal(resolveKeys([], [a,b], 'f8', {}, new Set(['a'])).rule?.key,'f8')
 const rival={command:'b',key:'f7'}
 const ordered=[a,b,rival],known=new Set(['a','b'])
 assert.equal(resolveKeys([],ordered,'f7',{},known).rule?.command,'b')
 assert.equal(primaryAssignment(presentAssignments([a,b],{...meta,primary:assignmentId(b)}),{...meta,primary:assignmentId(b)})?.rule.key,'f8')
 assert.equal(resolveKeys([],ordered,'f7',{},known).rule?.command,'b')
 await p.open('{}','[]')
 const next={settings:JSON.stringify({'mirai.keybindingsPresentation':{a:meta}}),keys:JSON.stringify([a,b])}
 const result=await p.savePair({settings:'{}',keys:'[]'},next)
 assert.deepEqual(result.settings.conflicts,[])
 assert.deepEqual(await p.open('{}','[]'),next)
})
test('shortcut filters combine categories context state and key',async ()=>{
 const {shortcutActions,matchesShortcut,groupShortcuts,duplicateAssignment}=await import('../../ui/src/settings/shortcutView')
 const {appBindings,baseRules}=await import('../../ui/src/settings/keymap')
 const rows=appBindings(),actions=shortcutActions(rows,baseRules(rows),[],{})
 const action=actions.find(action=>action.id==='workbench.action.nextEditor')
 assert.equal(action?.items.length,2)
 assert.equal(groupShortcuts(actions).get('navigation')?.some(item=>item.id===action?.id),true)
 assert.ok(action&&matchesShortcut(action,{query:'Ctrl+Tab',categories:['navigation','files'],origin:'mirai',state:'default',editable:'editable'}))
 assert.ok(action&&!matchesShortcut(action,{query:'Ctrl+Tab',categories:['files'],origin:'mirai'}))
 assert.ok(action&&matchesShortcut(action,{query:'workbench.action.nextEditor',categories:['navigation'],scope:'app'}))
 assert.ok(action&&matchesShortcut(action,{query:'Ctrl+Tab',categories:['navigation'],scope:'terminal'}))
 const typed={command:'cursorMove',key:'F9',when:'editorTextFocus',args:{to:'left'}}
 const cursor=shortcutActions([{id:'monaco:cursorMove:F9:editorTextFocus',scope:'monaco',label:'Move',defaultKey:'F9'}],[typed],[typed],{})[0]
 assert.equal(duplicateAssignment(cursor,{...typed,key:'f9',args:{to:'right'}}),true)
 assert.equal(duplicateAssignment(cursor,{...typed,when:'terminalFocus'}),false)
 assert.ok(action&&matchesShortcut(action,{query:action.row.label.toUpperCase(),categories:[]}))
 assert.ok(action&&matchesShortcut(action,{query:action.description,categories:[]}))
 const sequenced=shortcutActions(cursor.rows,[{...typed,key:'F7 F8'}],[],{})[0]
 assert.equal(matchesShortcut(sequenced,{query:'f7 f8',categories:[],origin:'monaco'}),true)
})
test('prefix expires or resets when focus moves',()=>{
 const state=new ChordState()
 state.begin('ctrl+k',1,0)
 assert.equal(state.next('x',1,100),'ctrl+k x')
 state.begin('ctrl+k',1,0)
 assert.equal(state.next('x',2,110),'x')
 state.begin('ctrl+k',1,0)
 assert.equal(state.next('x',1,6000),'x')
})
import {applyPlan,planImport} from '../../../packages/contracts/src/importPlan'
import {exportSettings} from '../../../packages/contracts/src/exportSettings'
test('VSC-01 AC-01 Import preview',()=>{
 const items=planImport('settings','{"editor.fontSize":15}','{"editor.fontSize":18,"unknown":true,"editor.wordWrap":"on"}',[])
 assert.deepEqual(items.map(i=>i.status),['conflict','unsupported','ready'])
 const [theme]=planImport('settings','{}','{"workbench.colorTheme":"retired-light"}',[])
 assert.equal(theme.status,'unsupported')
 assert.equal(theme.selected,false)
 const unknown=planImport('keys','[{"key":"f7","command":"a"}]','[{"key":"f7","command":"b","when":"extensionMissing"}]',['a','b'])
 assert.equal(unknown[0].status,'unsupported')
 assert.equal(unknown[0].selected,false)
})
test('VSC-01 AC-02 Import preview',()=>{
 const rows=planImport('keys','[{"key":"ctrl+w","command":"a"}]','[{"key":"ctrl+w","command":"b"}]',['a','b'])
 assert.equal(rows[0].status,'conflict')
 assert.equal(rows[0].selected,false)
 const standard=[{key:'f7',command:'a',when:'editorTextFocus'}]
 const conflict=planImport('keys','[]','[{"key":"f7","command":"b","when":"editorTextFocus"}]',['a','b'],standard)
 assert.equal(conflict[0].status,'conflict')
 assert.equal(conflict[0].selected,false)
 const independent=planImport('keys','[]','[{"key":"f7","command":"b","when":"!editorTextFocus"}]',['a','b'],standard)
 assert.equal(independent[0].status,'ready')
 assert.equal(independent[0].selected,true)
})
test('VSC-05 AC-09 Settings and migration',()=>{
 const result=exportSettings('settings','{"editor.fontSize":15,"mirai.locale":"en","unknown":1}',[])
 assert.deepEqual(JSON.parse(result.text),{'editor.fontSize':15})
 assert.deepEqual(result.omitted,['mirai.locale','unknown'])
 const rules=[{key:'f7',command:'workbench.action.nextEditor'},{key:'f8',command:'mirai.markdown.bold'},{key:'f9',command:'workbench.action.nextEditor',when:'mirai.markdownFocus'},{key:'',command:'-workbench.action.nextEditor'}]
 const keys=exportSettings('keys',JSON.stringify(rules),['workbench.action.nextEditor','mirai.markdown.bold'])
 assert.deepEqual(JSON.parse(keys.text),[rules[0]])
 assert.deepEqual(keys.omitted,rules.slice(1).map(rule=>rule.command))
})
test('rejects invalid session defaults before persisting the profile',()=>{
 for(const [key,value] of Object.entries({'mirai.sessions.accessMode':'ask','mirai.sessions.defaultAgent':'unknown','mirai.sessions.toolCalls':'show','mirai.sessions.systemNotifications':'always'})){
  assert.equal(invalidSetting({[key]:value}),key)
 }
 assert.equal(invalidSetting({'mirai.sessions.accessMode':'ask-for-approval','mirai.sessions.defaultAgent':'codex','mirai.sessions.toolCalls':'hidden'}),undefined)
 assert.equal(invalidSetting({'mirai.sessions.systemNotifications':'activity'}),undefined)
})

test('FINDING-027 excluído durante edição conserva o rascunho até copiar e descartar',async t=>{
  const f=await fixture(t)
  const path='relatorio.txt'
  writeFileSync(join(f.root,path),'inicial')
  const {revision,base}=await f.call('draft.read',f.scope,{path})
  rmSync(join(f.root,path))
  await f.call('draft.put',f.scope,{path,revision,base,content:'minha edição'})
  const pending=await f.call('draft.read',f.scope,{path})
  assert.equal(pending.conflict,true)
  assert.match(String(pending.missing),/ENOENT/)
  assert.equal(pending.content,'minha edição')
  const copy={path:'copia.txt',content:pending.content}
  await f.call('files.create',f.scope,copy)
  await assert.rejects(f.call('files.create',f.scope,{...copy,content:'substituição'}),{code:'EEXIST'})
  assert.equal(readFileSync(join(f.root,copy.path),'utf8'),pending.content)
  await f.call('draft.put',f.scope,{path,revision:pending.revision,base,content:'',discard:true})
  assert.deepEqual((await f.call('draft.list',f.scope)).drafts,[])
  assert.throws(()=>readFileSync(join(f.root,path)),{code:'ENOENT'})
})

import {defaultModelKey,defaultEffortKey} from '../../../packages/contracts/src/catalog'
import {sessionDefaultsFromSettings} from '../../ui/src/sessions/defaults'

test('MOD-PROFILE tipos e defaults',()=>{
 for(const provider of ['claude','codex','opencode','copilot'] as const){
  const model=defaultModelKey(provider),effort=defaultEffortKey(provider)
  assert.equal(defaults[model],'default')
  assert.equal(defaults[effort],'default')
  assert.equal(invalidSetting({[model]:'retired-model',[effort]:'high'}),undefined)
  assert.equal(invalidSetting({[model]:'  '}),model)
  assert.equal(invalidSetting({[model]:12}),model)
  assert.equal(invalidSetting({[effort]:'unsupported'}),effort)
  assert.ok(preferenceCatalog[model].title['pt-BR'])
  assert.ok(preferenceCatalog[effort].title.en)
 }
})
test('MOD-PROFILE projeção e seleção',()=>{
 const settings={'mirai.sessions.defaultAgent':'codex','mirai.sessions.defaultModel.codex':'gpt-custom',
  'mirai.sessions.defaultEffort.codex':'high','mirai.sessions.defaultModel.claude':'sonnet-custom','mirai.sessions.defaultEffort.claude':'low',
  'mirai.sessions.accessMode':'ask-for-approval'}
 assert.deepEqual(sessionDefaultsFromSettings(settings),{provider:'codex',model:'gpt-custom',effort:'high',accessMode:'ask-for-approval',archiveDays:15,toolCalls:'collapsed'})
 assert.deepEqual(sessionDefaultsFromSettings({...settings,'mirai.sessions.defaultAgent':'claude'}),{provider:'claude',model:'sonnet-custom',effort:'low',accessMode:'ask-for-approval',archiveDays:15,toolCalls:'collapsed'})
 assert.deepEqual(sessionDefaultsFromSettings({...settings,'mirai.sessions.defaultAgent':'copilot'}),{provider:'copilot',accessMode:'ask-for-approval',archiveDays:15,toolCalls:'collapsed'})
 assert.deepEqual(sessionDefaultsFromSettings({'mirai.sessions.defaultAgent':'codex','mirai.sessions.defaultModel.codex':'default','mirai.sessions.defaultEffort.codex':'default'}),{provider:'codex',accessMode:'full-access',archiveDays:15,toolCalls:'collapsed'})
})
test('MOD-02 AC-08',async t=>{
 const {p,dir}=profileFixture(t)
 await p.open('{}','[]')
 const [first,second]=await Promise.all([
  p.save('settings','{}','{"mirai.sessions.defaultModel.codex":"gpt","mirai.sessions.defaultEffort.codex":"high"}'),
  p.save('settings','{}','{"mirai.sessions.defaultModel.claude":"sonnet","mirai.sessions.defaultEffort.claude":"low"}')])
 assert.deepEqual(first.conflicts,[]);assert.deepEqual(second.conflicts,[])
 assert.deepEqual(readConfig(readFileSync(join(dir,'settings.json'),'utf8')),{'mirai.sessions.defaultModel.codex':'gpt','mirai.sessions.defaultEffort.codex':'high','mirai.sessions.defaultModel.claude':'sonnet','mirai.sessions.defaultEffort.claude':'low'})
})
test('MOD-02 AC-10',async t=>{
 const {p,dir}=profileFixture(t)
 const original='{\n  // keep formatting\n  "unknown.extension": { "enabled": true },\n  "mirai.sessions.defaultModel.codex": "old"\n}'
 await p.open(original,'[]')
 const edited=editConfig(original,['mirai.sessions.defaultModel.codex'],'new')
 const result=await p.save('settings',original,edited)
 assert.deepEqual(result.conflicts,[])
 assert.equal(readFileSync(join(dir,'settings.json'),'utf8'),original.replace('"old"','"new"'))
})

test('MOD-FIRSTUSE-STATE perfil novo',async t=>{
 const {p,dir}=profileFixture(t)
 assert.deepEqual(await p.firstUse(),{status:'pending',autoOpen:true})
 await p.open('{}','[]')
 assert.deepEqual(await p.firstUse(),{status:'pending',autoOpen:false})
 const restarted=new Preferences(dir,()=>{})
 t.after(()=>restarted.close())
 assert.deepEqual(await restarted.firstUse(),{status:'pending',autoOpen:true})
})
test('MOD-FIRSTUSE-STATE perfil existente',async t=>{
 for(const kind of ['settings','database','legacy'] as const){
  const {p,dir}=profileFixture(t)
  if(kind==='settings')await p.open('{"editor.fontSize":18}','[]')
  if(kind==='database'){mkdirSync(join(dir,'service'));writeFileSync(join(dir,'service','mirai.sqlite'),'legacy')}
  assert.deepEqual(await p.firstUse(kind==='legacy'),{status:'existing',autoOpen:false})
  assert.deepEqual(await p.firstUse(),{status:'existing',autoOpen:false})
 }
})
test('MOD-FIRSTUSE-STATE ciclo',async t=>{
 const {p,dir}=profileFixture(t)
 const claims=await Promise.all([p.firstUse(),p.firstUse()])
 assert.equal(claims.filter(value=>value.autoOpen).length,1)
 await p.open('{"mirai.sessions.defaultAgent":"codex"}','[]')
 await p.finishFirstUse('skipped')
 await p.save('settings','{"mirai.sessions.defaultAgent":"codex"}','{}')
 const restarted=new Preferences(dir,()=>{})
 t.after(()=>restarted.close())
 assert.deepEqual(await restarted.firstUse(),{status:'skipped',autoOpen:false})
 await restarted.finishFirstUse('completed')
 const again=new Preferences(dir,()=>{})
 t.after(()=>again.close())
 assert.deepEqual(await again.firstUse(),{status:'completed',autoOpen:false})
})
test('MOD-FIRSTUSE-STATE falha e retry',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'mirai-first-use-'))
 let fail=true
 const p=new Preferences(dir,()=>{},async(path,base,next)=>{
  if(path.endsWith('first-use.json')&&fail)throw Error('write failed')
  return replaceProfileFile(path,base,next)
 })
 t.after(()=>{p.close();rmSync(dir,{recursive:true,force:true})})
 await assert.rejects(p.firstUse(),/write failed/)
 fail=false
 assert.deepEqual(await p.firstUse(),{status:'pending',autoOpen:true})
 fail=true
 await assert.rejects(p.finishFirstUse('skipped'),/write failed/)
 assert.deepEqual(await p.firstUse(),{status:'pending',autoOpen:false})
 fail=false
 await p.finishFirstUse('skipped')
 assert.deepEqual(await p.firstUse(),{status:'skipped',autoOpen:false})
})

import {GuidedChord} from '../../../packages/contracts/src/chords'
const creationRules=[{key:'Ctrl+N 1',command:'session',when:'creation'},{key:'Ctrl+N 2',command:'terminal',when:'creation'},{key:'Ctrl+N 3',command:'file',when:'creation'}]
const creationKnown=new Set(['session','terminal','file','other'])
test('NAME-PREFIX resolves only applicable effective creation prefixes',()=>{
 assert.equal(resolveKeys(creationRules,[],'Ctrl+N',{creation:true,terminalFocus:true},creationKnown).pending,true)
 assert.equal(resolveKeys(creationRules,[],'Ctrl+N',{creation:false},creationKnown).pending,false)
 assert.equal(resolveKeys(creationRules,[],'Ctrl+T',{creation:true,terminalFocus:true},creationKnown).pending,false)
})
test('NAME-PREFIX retains terminal origin through menu focus without normal timeout',()=>{
 const state=new GuidedChord<string>()
 state.begin('Ctrl+N','shell',{creation:true,terminalFocus:true},creationKnown,focus=>focus==='menu',()=>true)
 assert.equal(state.resolve(creationRules,[],'ArrowDown','menu'),undefined)
 const result=state.resolve(creationRules,[],'2','menu')
 assert.equal(result?.origin,'shell')
 assert.equal(result?.rule?.command,'terminal')
 assert.equal(state.resolve(creationRules,[],'2','menu'),undefined)
})
test('NAME-PREFIX cancels on Escape, menu closure or unrelated focus',()=>{
 for(const [key,focus,open] of [['Escape','menu',true],['1','menu',false],['1','elsewhere',true]] as const){
  const state=new GuidedChord<string>()
  state.begin('Ctrl+N','shell',{creation:true},creationKnown,f=>f==='menu',()=>open)
  assert.equal(state.resolve(creationRules,[],key,focus),undefined)
  assert.equal(state.resolve(creationRules,[],'1','menu'),undefined)
 }
})
test('NAME-PREFIX resolves remapped suffixes, removed assignments and conflicts',()=>{
 const custom=[...creationRules.map(rule=>({...rule,command:'-'+rule.command})),{command:'session',key:'Ctrl+J S',when:'creation'}]
 const ctx={creation:true}
 assert.equal(resolveKeys(creationRules,custom,'Ctrl+N',ctx,creationKnown).pending,false)
 assert.equal(resolveKeys(creationRules,custom,'Ctrl+J',ctx,creationKnown).pending,true)
 const state=new GuidedChord<string>()
 state.begin('Ctrl+J','editor',ctx,creationKnown,f=>f==='menu',()=>true)
 assert.equal(state.resolve(creationRules,custom,'1','menu'),undefined)
 assert.equal(state.resolve(creationRules,custom,'S','menu')?.rule?.command,'session')
 assert.equal(resolveKeys(creationRules,[...custom,{command:'other',key:'Ctrl+J'}],'Ctrl+J',ctx,creationKnown).rule?.command,'other')
 assert.equal(resolveKeys(creationRules,[],'Ctrl+N',ctx,creationKnown).pending,true)
})

test('trechos preservam indentação, cercas e a última linha com texto selecionado',()=>{
  assert.equal(formatSnippet('src/a.ts',sourceSnippet('  a\nb\n',7)), 'src/a.ts:7-8\n```\n  a\nb\n```\n')
  assert.equal(formatSnippet('a.md',sourceSnippet('```',2)), 'a.md:2\n````\n```\n````\n')
  assert.deepEqual(markdownSnippet('a\r\nb','b'),{text:'b',first:2,last:2})
  assert.deepEqual(markdownSnippet('a\na','a'),{text:'a'})
})

test('menções usam a raiz da atividade e distinguem worktrees e arquivos externos',()=>{
  assert.equal(workspacePath('C:\\Users\\Ana\\repo\\src/a.ts','c:\\Users\\Ana\\repo\\'),'src/a.ts')
  assert.equal(workspacePath('/app/worktrees/api/src/a.ts','/app'),'worktrees/api/src/a.ts')
  assert.equal(workspacePath('/app2/a.ts','/app'),'/app2/a.ts')
})

test('o texto de um trecho não é reescrito pelas menções do rascunho',()=>{
  const mentions=new Map<string,string>()
  const snippet=formatSnippet('script.ts',sourceSnippet('@sample @scope/pkg',5))
  const full='@docs/sample\n'+snippet
  const short=shorten(full,mentions)
  assert.equal(short,'@sample\n'+snippet)
  assert.equal(expand(short,mentions),full)
  assert.equal(mentionParts(short).filter(part=>part.mention).length,1)
})
import './baseT7'

async function tabFixture(t:TestContext){
  const f=await fixture(t)
  const target=f.scope,scope=stripKey(target)
  const files=['a.txt','b.txt'].map(path=>({kind:'file' as const,target,path}))
  for(const file of files)writeFileSync(join(f.root,file.path),file.path)
  const initial=await f.call('tabs.read',target) as TabStrip
  await f.call('tabs.save',target,{...initial,tabs:[...initial.tabs,...files],layout:undefined})
  const service={send:((_req,send)=>send()) as EditorTransport}
  editorFor(t,f,'a.txt',(req,send)=>service.send(req,send))
  let strips:Record<string,TabStrip>={},issues:Record<string,TabIssue[]>={}
  const queue=createTabQueue(change=>{strips=change(strips)},change=>{issues=change(issues)})
  const [a,b]=files.map(tabKey)
  return {...queue,...f,service,a,b,target,keys:()=>strips[scope]?.tabs.map(tabKey),issues:()=>issues[scope]}
}

test('Links no código usam a pasta do documento e ignoram destinos fora da área',()=>{
  const line='[Intro](../intro%20v2.md#top) <a href="img/a.svg"> ./file.ts [web](https://example.org) ../../outside'
  const links=[...lineLinks('docs/readme.md',line)]
  assert.deepEqual(links.map(l=>l.path),['intro v2.md','docs/img/a.svg','docs/file.ts'])
  assert.deepEqual(links.map(l=>line.slice(l.start,l.end)),['[Intro](../intro%20v2.md#top)','img/a.svg','./file.ts'])
  for(const href of ['%2e%2e/%2e%2e/secret','file:///etc/example','%ZZ','/root','#anchor']){
    assert.equal(relativePath('docs/readme.md',href),undefined)
  }
})

test('Links no código mantêm parênteses do nome e separam os delimitadores',()=>{
  const samples=[
    ['[More](./other(v2).md)','other(v2).md'],
    ['[A](../x(a(b)c).md#top "Title")','../x(a(b)c).md'],
    ['[B](<./folder name/test(2).ts>)','folder name/test(2).ts'],
    ['[C](./a\\(b\\).md)','a(b).md'],
    ['[D](./a%28b%29.md?q=1)','a(b).md'],
    ['./dir(v2)/file.ts','dir(v2)/file.ts'],
  ]
  const line=samples.map(([text])=>'('+text+')').join(' ')
  const links=[...lineLinks('docs/index.md',line)]
  assert.deepEqual(links.map(l=>line.slice(l.start,l.end)),samples.map(([text])=>text))
  assert.deepEqual(links.map(l=>l.path),samples.map(([,path])=>relativePath('docs/index.md',path)))
  assert.deepEqual([...lineLinks('docs/index.md','[E](../../invalid(1).md) [F](https://example.org/a(b))')],[])
})

test('O código Markdown preserva níveis omitidos e ignora títulos de exemplo e metadados',()=>{
  const lines=['---','# YAML','---','# Guide','### Code','~~~sh','# Example','~~~','Next','===','Done']
  const ranges=markdownRanges({getLineCount:()=>lines.length,getLineContent:n=>lines[n-1]})
  assert.deepEqual(ranges,[{start:4,end:8,level:1},{start:5,end:8,level:3},{start:9,end:11,level:1}])
})

test('Abas · abrir em segundo plano preserva o grupo ativo e a seleção de cada painel',async t=>{
  const f=await tabFixture(t)
  await f.update(f.target,{select:f.a})
  await f.update(f.target,{split:f.b,side:'right'})
  const read=async()=>await f.call('tabs.read',f.target) as TabStrip
  const before=await read()
  const file={kind:'file' as const,target:f.target,path:'extra.txt'}
  writeFileSync(join(f.root,file.path),'extra')
  await f.update(f.target,{open:file,group:'primary',background:true})
  const next=await read()
  assert.equal(next.selected,before.selected)
  assert.equal(next.layout?.focus,'secondary')
  assert.deepEqual(next.layout?.groups.map(g=>g.selected),before.layout?.groups.map(g=>g.selected))
  assert.ok(next.layout?.groups.find(g=>g.id==='primary')?.keys.includes(tabKey(file)))
  await f.update(f.target,{open:file,group:'secondary',background:true})
  assert.deepEqual(await read(),next)
})

test('Abas · releitura indisponível preserva a edição local e uma verificação não repete a gravação',async t=>{
  const f=await tabFixture(t)
  await f.update(f.target)
  let saves=0
  f.service.send=async(req,send)=>{
    if(req.action==='tabs.save')saves++
    if(saves)throw Error('offline')
    return send()
  }
  await f.update(f.target,{close:f.a,remember:true})
  assert.equal(f.keys().includes(f.a),false)
  assert.equal(f.issues()[0].outcome,'unknown')
  await f.retry(f.target,f.issues()[0])
  assert.equal(f.issues()[0].outcome,'unknown')
  assert.equal(saves,1)
  f.service.send=(_,send)=>send()
  await f.retry(f.target,f.issues()[0])
  assert.equal(f.issues()[0].outcome,'confirmedOpen')
  assert.ok(f.keys().includes(f.a))
  const other=await f.call('workspace.create',env,{title:'B',selection:[],accessMode:'full-access'})
  await f.update(other.target as Target)
  await f.update(f.target,{close:f.b,remember:true})
  assert.equal(f.issues()[0].key,f.a)
  await assert.rejects(flushTabs(true),/offline/)
  await f.retry(f.target,f.issues()[0])
  await flushTabs(true)
  assert.deepEqual(f.issues(),[])
})

test('Abas · conflito único e resposta perdida ao fechar e reabrir não consomem outra entrada',async t=>{
  const f=await tabFixture(t)
  await f.update(f.target,{close:f.b,remember:true})
  let saves=0
  f.service.send=async(req,send)=>{
    if(req.action!=='tabs.save')return send()
    if(++saves===1)throw new ApplicationError({code:'tabRevisionChanged',args:[]})
    await send()
    throw Error('lost reply')
  }
  await f.update(f.target,{close:f.a,remember:true})
  assert.equal(saves,2)
  assert.deepEqual(f.issues(),[])
  await f.update(f.target,{reopen:true})
  assert.equal(saves,3)
  assert.deepEqual(f.keys().slice(1),[f.a])
  assert.deepEqual(f.issues(),[])
  await f.update(f.target,{reopen:true})
  assert.deepEqual(f.keys().slice(1),[f.a,f.b])
  await flushTabs(true)
})

test('Abas · intenção mais recente substitui o fechamento recusado e arquivo removido não abre outra aba',async t=>{
  const f=await tabFixture(t)
  const gate=barrier(),waiting=barrier()
  await f.update(f.target)
  f.service.send=async(req,send)=>{
    if(req.action!=='tabs.save')return send()
    waiting.resolve()
    await gate.promise
    throw Error('late')
  }
  const first=f.update(f.target,{close:f.a,remember:true})
  await waiting.promise
  const next=f.update(f.target,{open:{kind:'file',path:'a.txt',target:f.target}})
  f.service.send=(_,send)=>send()
  gate.resolve()
  await Promise.all([first,next])
  assert.deepEqual(f.issues(),[])
  await f.update(f.target,{close:f.b,remember:true})
  await f.update(f.target,{close:f.a,remember:true})
  rmSync(join(f.root,'a.txt'))
  await f.update(f.target,{reopen:true})
  assert.equal(f.issues()[0].outcome,'unavailable')
  assert.equal(f.keys().length,1)
  await f.update(f.target,{reopen:true})
  assert.deepEqual(f.keys().slice(1),[f.b])
  await flushTabs(true)
})

test('Abas · falha inicial, dois conflitos e sessão encerrada têm resultados distintos',async t=>{
  const f=await tabFixture(t)
  f.service.send=async()=>{throw Error('network')}
  await f.update(f.target)
  assert.equal(f.issues()[0].intent,'loadTabs')
  await flushTabs(true)
  let saves=0
  f.service.send=async(req,send)=>{
    if(req.action==='tabs.save'){
      saves++
      throw new ApplicationError({code:'tabRevisionChanged',args:[]})
    }
    return send()
  }
  await f.retry(f.target,f.issues()[0])
  assert.deepEqual(f.issues(),[])
  const session=f.keys()[0]
  await f.update(f.target,{close:session,remember:true})
  assert.equal(saves,2)
  assert.equal(f.issues()[0].outcome,'confirmedOpen')
  f.service.send=(_,send)=>send()
  await f.retry(f.target,f.issues()[0])
  await f.call('session.end',f.session)
  await f.update(f.target,{reopen:true})
  assert.equal(f.issues()[0].outcome,'unavailable')
  assert.equal(f.issues()[0].cause,'sessionUnavailable')
  assert.deepEqual(f.keys(),[f.a,f.b])
  await flushTabs(true)
})

test('Abas · o serviço classifica falta de espaço sem transportar detalhes do perfil',async t=>{
  const f=await tabFixture(t)
  const once=t.mock.method(f.store,'once',()=>{throw Object.assign(Error('private'),{code:'ERR_SQLITE_ERROR',errcode:13})})
  await f.update(f.target,{close:f.a,remember:true})
  assert.equal(f.issues()[0].cause,'ENOSPC')
  assert.equal(f.issues()[0].outcome,'confirmedOpen')
  once.mock.restore()
  await f.retry(f.target,f.issues()[0])
  await flushTabs(true)
})

test('Abas · reabertura incerta verifica o alvo sem gravar nem consumir a entrada anterior',async t=>{
  const f=await tabFixture(t)
  await f.update(f.target,{close:f.a,remember:true})
  await f.update(f.target,{close:f.b,remember:true})
  let offline=false
  f.service.send=async(req,send)=>{
    if(req.action==='tabs.save'){
      await send()
      offline=true
    }
    if(offline)throw Error('offline')
    return send()
  }
  await f.update(f.target,{reopen:true})
  const issue=f.issues()[0]
  assert.equal(issue.outcome,'unknown')
  assert.equal(issue.key,f.b)
  const calls:string[]=[]
  f.service.send=(req,send)=>{calls.push(req.action);return send()}
  await f.retry(f.target,issue)
  assert.deepEqual(calls,['tabs.read'])
  assert.deepEqual(f.keys().slice(1),[f.b])
  assert.deepEqual(f.issues(),[])
  await f.update(f.target,{reopen:true})
  assert.deepEqual(f.keys().slice(1),[f.a,f.b])
  await flushTabs(true)
})

test('Abas · confirma a seleção salva sem resposta e mantém a recusa após uma leitura independente',async t=>{
  const f=await tabFixture(t)
  let apply=true
  f.service.send=async(req,send)=>{
    if(req.action!=='tabs.save')return send()
    if(apply)await send()
    throw Error('offline')
  }
  await f.update(f.target,{select:f.b})
  assert.deepEqual(f.issues(),[])
  apply=false
  await f.update(f.target,{select:f.a})
  await f.update(f.target)
  assert.equal(f.issues()[0].outcome,'unchanged')
  f.dismiss(f.target,f.issues()[0])
})

for(const choice of ['discardDraft','saveDraft'] as const)test('Fechamento · preserva edição recusada e confirma sem repetir '+choice,async t=>{
  const f=await tabFixture(t)
  const file={kind:'file' as const,target:f.scope,path:'a.txt'}
  const initial=await loadEditor(file)
  f.service.send=async(req,send)=>{
    if(req.action==='draft.put')throw Error('offline')
    return send()
  }
  await assert.rejects(writeDraft(file,'local',initial))
  const refused=await resolveClose(file,choice,await resolveClose(file,'checkDraft'))
  assert.equal(refused.issue?.outcome,'unchanged')
  assert.equal(pendingDraft(file)?.text,'local')
  let writes=0
  f.service.send=async(req,send)=>{
    if(writes)throw Error('offline')
    const data=await send()
    if(req.action===(choice==='saveDraft'?'draft.save':'draft.put')){
      writes++
      throw Error('lost reply')
    }
    return data
  }
  const uncertain=await resolveClose(file,choice,refused)
  assert.equal(uncertain.issue?.outcome,'unknown')
  f.service.send=(_,send)=>send()
  assert.ok((await resolveClose(file,'checkDraft',uncertain)).done)
  assert.equal(writes,1)
  assert.equal(pendingDraft(file),undefined)
  assert.equal(readFileSync(join(f.root,file.path),'utf8'),choice==='saveDraft'?'local':'a.txt')
})

test('Fechamento · uma edição posterior à confirmação impede descartar a nova versão',async t=>{
  const f=await tabFixture(t)
  const file={kind:'file' as const,target:f.scope,path:'a.txt'}
  const version=await loadEditor(file)
  await writeDraft(file,'local',version)
  const prompt=await resolveClose(file,'checkDraft')
  await writeDraft(file,'new',version)
  const result=await resolveClose(file,'discardDraft',prompt)
  assert.equal(result.issue?.outcome,'changed')
  assert.equal((await loadEditor(file)).content,'new')
})

test('Fechamento · confirma o primeiro salvamento pelo destino e pela substituição da aba',async t=>{
  const f=await tabFixture(t)
  const file:UntitledTab={kind:'untitled',target:f.scope,id:crypto.randomUUID(),number:1}
  const state=await f.call('tabs.read',f.scope) as TabStrip
  await f.call('tabs.save',f.scope,{revision:state.revision,tabs:[...state.tabs,file],selected:tabKey(file)})
  await writeDraft(file,'local',await loadEditor(file))
  f.service.send=async(req,send)=>{
    const result=await send()
    if(req.action==='draft.saveUntitled')throw Error('lost reply')
    return result
  }
  const saved=await saveUntitledFile(file,f.scope,'new.txt')
  assert.equal(saved.path,'new.txt')
  assert.equal(readFileSync(join(f.root,saved.path),'utf8'),'local')
})

test('Painéis · uma seleção posterior preserva a pendência de movimento e impede repetição obsoleta',async t=>{
  const f=await tabFixture(t)
  await f.update(f.target,{split:f.b,side:'right'})
  f.service.send=async(req,send)=>{
    if(req.action==='tabs.save')throw Error('offline')
    return send()
  }
  await f.update(f.target,{move:f.a,group:'secondary',anchor:{key:f.b,edge:'before'}})
  const refusal=f.issues()[0]
  assert.equal(refusal.intent,'moveTab')
  assert.equal(refusal.retryLayout,true)
  f.service.send=(_,send)=>send()
  await f.update(f.target,{select:f.a})
  assert.equal(f.issues()[0].intent,'moveTab')
  assert.equal(f.issues()[0].retryLayout,false)
  await f.retry(f.target,refusal)
  const state=await f.call('tabs.read',f.target) as TabStrip
  assert.equal(state.selected,f.a)
  assert.deepEqual(state.layout?.groups[1].keys,[f.b])
  f.dismiss(f.target,f.issues()[0])
  assert.deepEqual(f.issues(),[])
})

test('Painéis · resposta perdida na divisão e verificação indisponível não repetem a operação',async t=>{
  const f=await tabFixture(t)
  let writes=0
  f.service.send=async(req,send)=>{
    if(writes)throw Error('offline')
    const result=await send()
    if(req.action==='tabs.save'){writes++;throw Error('lost')}
    return result
  }
  await f.update(f.target,{split:f.b,side:'bottom'})
  assert.equal(f.issues()[0].intent,'splitPane')
  assert.equal(f.issues()[0].outcome,'unknown')
  await f.retry(f.target,f.issues()[0])
  assert.equal(f.issues()[0].outcome,'unknown')
  f.service.send=(_,send)=>send()
  await f.retry(f.target,f.issues()[0])
  assert.deepEqual(f.issues(),[])
  const state=await f.call('tabs.read',f.target) as TabStrip
  assert.equal(state.layout?.split?.axis,'rows')
  assert.equal(state.layout?.focus,'secondary')
  assert.equal(state.revision,2)
})

test('Painéis · repetir movimento, proporção e restauração somente sobre a organização conferida',async t=>{
  const f=await tabFixture(t)
  await f.update(f.target,{split:f.b,side:'right'})
  for(const edit of [{move:f.a,group:'secondary',anchor:{key:f.b,edge:'after'}},
    {resize:.62,axis:'columns'},{resetLayout:true}] as const){
    f.service.send=async(req,send)=>{
      if(req.action==='tabs.save')throw Error('offline')
      return send()
    }
    await f.update(f.target,edit)
    assert.equal(f.issues()[0].retryLayout,true)
    await f.retry(f.target,f.issues()[0])
    assert.equal(f.issues().length,1)
    f.service.send=(_,send)=>send()
    await f.retry(f.target,f.issues()[0])
    assert.deepEqual(f.issues(),[])
    const state=await f.call('tabs.read',f.target) as TabStrip
    if('move' in edit)assert.deepEqual(state.layout?.groups[1].keys,[f.b,f.a])
    if('resize' in edit)assert.equal(state.layout?.ratio,.62)
    if('resetLayout' in edit)assert.equal(state.layout?.groups.length,1)
    assert.equal(state.selected,f.a)
  }
})

test('Painéis · uma mudança simultânea na releitura impede repetir a divisão sobre outra seleção',async t=>{
  const f=await tabFixture(t)
  f.service.send=async(req,send)=>{
    if(req.action==='tabs.save')throw Error('offline')
    return send()
  }
  await f.update(f.target,{split:f.a,side:'right'})
  const current=await f.call('tabs.read',f.target) as TabStrip
  await f.call('tabs.save',f.target,{...current,layout:undefined,selected:f.b})
  f.service.send=(_,send)=>send()
  await f.retry(f.target,f.issues()[0])
  assert.equal(f.issues()[0].retryLayout,false)
  const state=await f.call('tabs.read',f.target) as TabStrip
  assert.equal(state.selected,f.b)
  assert.equal(state.layout?.groups.length,1)
  f.dismiss(f.target,f.issues()[0])
})

test('Painéis · conflito com organização alterada preserva a seleção concorrente sem gravar novamente',async t=>{
  const f=await tabFixture(t)
  let writes=0
  f.service.send=async(req,send)=>{
    if(req.action==='tabs.save' && ++writes===1){
      const current=await f.call('tabs.read',f.target) as TabStrip
      await f.call('tabs.save',f.target,{...current,layout:undefined,selected:f.b})
    }
    return send()
  }
  await f.update(f.target,{split:f.a,side:'right'})
  assert.equal(writes,1)
  assert.equal(f.issues()[0].cause,'tabRevisionChanged')
  assert.ok(!f.issues()[0].retryLayout)
  const state=await f.call('tabs.read',f.target) as TabStrip
  assert.equal(state.selected,f.b)
  assert.equal(state.layout?.groups.length,1)
  f.dismiss(f.target,f.issues()[0])
})

test('Nova aba · a consulta após resposta perdida mantém a identidade do arquivo sem repetir a criação',async t=>{
  const f=await tabFixture(t)
  const file:UntitledTab={kind:'untitled',id:crypto.randomUUID(),number:1,target:f.target}
  let saves=0,offline=false
  f.service.send=async(req,send)=>{
    if(offline)throw Error('offline')
    if(req.action!=='tabs.save' || !(req.payload.tabs as TabStrip['tabs']).some(tab=>tabKey(tab)===tabKey(file)))return send()
    if(++saves===1)throw Error('denied')
    await send()
    offline=true
    throw Error('lost reply')
  }
  await f.update(f.target,{open:file})
  const [issue]=f.issues()
  assert.equal(issue.intent,'openTab')
  assert.equal(issue.outcome,'confirmedClosed')
  assert.equal(issue.key,tabKey(file))
  await f.update(f.target,{select:f.b})
  assert.equal(f.issues()[0],issue)
  await f.retry(f.target,issue)
  assert.equal(f.issues()[0].outcome,'unknown')
  offline=false
  await f.retry(f.target,f.issues()[0])
  assert.deepEqual(f.issues(),[])
  assert.equal(f.keys().filter(key=>key===tabKey(file)).length,1)
  assert.equal(saves,2)
})

test('Janela · seleção salva com resposta perdida exige consulta sem repetir a gravação',async t=>{
  const f=await tabFixture(t)
  let writes=0,offline=true
  f.service.send=async(req,send)=>{
    if(req.action==='navigation.select'){
      writes++
      await send()
      throw Error('lost reply')
    }
    if(offline)throw Error('offline')
    return send()
  }
  await saveNavigation(f.target)
  assert.equal(windowIssues()[0].outcome,'unknown')
  await retryWindowIssue(windowIssues()[0])
  assert.equal(windowIssues()[0].outcome,'unknown')
  offline=false
  await retryWindowIssue(windowIssues()[0])
  assert.deepEqual(windowIssues(),[])
  assert.equal(writes,1)
  assert.equal((await f.call('navigation.read',f.target)).workspaceId,f.target.workspaceId)
})

test('Janela · consulta a atividade anterior e permite salvar uma seleção recusada',async t=>{
  const f=await tabFixture(t)
  const other=(await f.call('workspace.create',env,{title:'B',selection:[],accessMode:'full-access'})).target as Target
  await saveNavigation(other)
  f.service.send=async(req,send)=>{
    if(req.action==='navigation.select')throw Error('offline')
    return send()
  }
  await saveNavigation(f.target)
  assert.equal(windowIssues()[0].outcome,'unchanged')
  assert.equal((await f.call('navigation.read',f.target)).workspaceId,other.workspaceId)
  const first=windowIssues()[0]
  f.service.send=(_,send)=>send()
  await retryWindowIssue(first)
  assert.equal((await f.call('navigation.read',f.target)).workspaceId,f.target.workspaceId)
  await saveNavigation(other)
  await retryWindowIssue(first)
  assert.equal((await f.call('navigation.read',f.target)).workspaceId,other.workspaceId)
  assert.deepEqual(windowIssues(),[])
})

test('Janela · uma seleção atrasada não apaga a escolha mais recente',async t=>{
  const f=await tabFixture(t)
  const other=(await f.call('workspace.create',env,{title:'B',selection:[],accessMode:'full-access'})).target as Target
  const wait=barrier(),start=barrier()
  f.service.send=async(req,send)=>{
    if(req.action==='navigation.select'&&req.target.workspaceId===f.target.workspaceId){
      start.resolve()
      await wait.promise
    }
    return send()
  }
  const first=saveNavigation(f.target)
  await start.promise
  const last=saveNavigation(other)
  wait.resolve()
  await Promise.all([first,last])
  assert.equal((await f.call('navigation.read',f.target)).workspaceId,other.workspaceId)
  assert.deepEqual(windowIssues(),[])
})

test('Janela · comandos nativos incertos não são reenviados e o foco mais recente prevalece',async()=>{
  let calls=0
  await windowAction('mirai:runMenuCommand',()=>{calls++;throw Error('lost reply')})
  const problem=windowIssues()[0]
  assert.equal(problem.retry,undefined)
  await retryWindowIssue(problem)
  assert.equal(calls,1)
  const wait=barrier()
  const late=windowAction('mirai:menuFocus',async()=>{await wait.promise;throw Error('offline')})
  await windowAction('mirai:menuFocus',()=>{})
  wait.resolve()
  await late
  assert.deepEqual(windowIssues(),[problem])
  clearWindowIssue('mirai:runMenuCommand')
})

test('Início · descoberta vazia ou inválida oferece recuperação e deduplica os ambientes',()=>{
  for(const raw of [undefined,null,{},[],[{id:''},{id:'  '},null]]){
    assert.throws(()=>startupEnvironments(raw),error=>error instanceof ApplicationError && error.issue.code==='environmentUnavailable')
  }
  assert.deepEqual(startupEnvironments([{id:'desktop'},null,{id:'desktop'},{id:'test'}]),[
    {id:'desktop',events:[]},{id:'test',events:[]},
  ])
  const first=startupFailure('desktop.environments',Error('SECRET /private'))
  const next=startupFailure('desktop.subscribe',new ApplicationError({code:'serviceDisconnected',args:[]}),first)
  assert.equal(next.cause,'serviceDisconnected')
  assert.equal(first.attempts.length,1)
  assert.equal(next.attempts.length,2)
  assert.doesNotMatch(JSON.stringify(next),/SECRET|private/)
})

test('Início · confirmação perdida do guia consulta o estado antes de tentar salvar de novo',async()=>{
  let writes=0,reads=0,offline=true
  const finish=finishFirstUse({
    firstUse:async()=>{
      reads++
      if(offline)throw Error('offline')
      return {autoOpen:false,status:'completed'}
    },
    finishFirstUse:async()=>{writes++;throw Error('lost reply')},
  },'completed')
  await assert.rejects(finish())
  await assert.rejects(finish())
  assert.equal(writes,1)
  offline=false
  await finish()
  assert.equal(writes,1)
  assert.equal(reads,3)
})

test('Início · estado pendente permite repetir o encerramento após recusa confirmada',async()=>{
  let writes=0
  const finish=finishFirstUse({
    firstUse:async()=>({autoOpen:false,status:'pending'}),
    finishFirstUse:async status=>{
      assert.equal(status,'skipped')
      if(++writes===1)throw Error('refused')
    },
  },'skipped')
  await assert.rejects(finish())
  await finish()
  assert.equal(writes,2)
})

test('Serviço · descarta páginas inválidas por inteiro e ignora callbacks da assinatura antiga',()=>{
  let receive!:(update:StreamUpdate)=>void
  let stops=0
  const results:(string|number)[]=[]
  const stop=observeEnvironment({subscribe(id,after,listener){
    assert.equal(id,'test')
    assert.equal(after,4)
    receive=listener
    return ()=>{stops++}
  }},'test',4,(events,error)=>results.push(error?serviceFailure(error).cause:events.length))
  const event={sequence:5,operationId:'test',kind:'workspace.created',target:env,payload:{}}
  const page={...env,connected:true,events:[event]}
  receive({...page,events:[event,{...event,sequence:6,target:{environmentId:'other'}}]})
  receive(page)
  stop()
  assert.deepEqual(results,['invalidEventSequenceOrEnvironment'])
  assert.equal(stops,1)
})

test('Serviço · falhas isoladas de assinatura preservam só causas conhecidas e retomam sem repetição',()=>{
  const reports:ReturnType<typeof serviceFailure>[]=[]
  const record=(_:unknown,error?:unknown)=>{
    if(error)reports.push(serviceFailure(error,reports.at(-1)))
  }
  observeEnvironment({subscribe(){throw Object.assign(Error('SECRET'),{code:'SECRET'})}},'test',0,record)()
  const stop=observeEnvironment({subscribe(id,_,receive){
    receive({environmentId:id,connected:false,events:[],issue:{code:'serviceExitedDuringStartup',args:['SECRET']}})
    receive({environmentId:id,connected:false,events:[],issue:{code:'incompatibleDatabaseVersion',args:[]}})
    receive({environmentId:id,connected:true,events:[]})
    return ()=>{}
  }},'test',0,record)
  stop()
  assert.deepEqual(reports.map(item=>item.cause),['unknown','serviceExitedDuringStartup','incompatibleDatabaseVersion'])
  assert.equal(reports[2].attempts.length,3)
  assert.equal(serviceHint(reports[2].cause),'serviceUpgradeHint')
  assert.doesNotMatch(JSON.stringify(reports),/SECRET/)
})

test('Assinaturas · zero, leitura anterior e ausência são distintos de falha sem conta confirmada',()=>{
  const balance={label:'Premium',unit:'credits',value:0}
  const current={provider:'copilot',windows:[],balances:[balance],status:'available',updatedAt:1}
  assert.deepEqual(usageResult('copilot',current)?.summary,balance)
  assert.equal(usageResult('copilot',{...current,status:'stale'})?.status,'stale')
  assert.equal(usageResult('copilot',null),null)
  const unavailable=usageResult('copilot',{...current,status:'unavailable',publicName:'SECRET'})
  assert.deepEqual(unavailable,{provider:'copilot',status:'unavailable',windows:[],balances:[],summary:null,updatedAt:null})
  for(const result of [undefined,{}, {...current,provider:'claude'}, {...current,updatedAt:Infinity},
    {...current,balances:[{...balance,value:NaN}]},{...current,windows:[{label:'X',percent:12,resetsAt:1e20}]}]){
    assert.throws(()=>usageResult('copilot',result),error=>error instanceof ApplicationError&&error.issue.code==='invalidResponse')
  }
})

test('Assinaturas · uma resposta tardia não substitui a consulta de outro ambiente',async()=>{
  const controller=new AbortController()
  let release!:(value:unknown)=>void
  const late=new Promise<unknown>(resolve=>{release=resolve})
  const old=readUsage('claude',()=>late,controller.signal)
  controller.abort()
  const current=await readUsage('claude',async()=>null,new AbortController().signal)
  release({provider:'claude',status:'available',windows:[{label:'X',percent:100}],updatedAt:1,balances:[]})
  await assert.rejects(old)
  assert.equal(current,null)
  const original=usageIssue('claude','usageStale')
  const next=usageIssue('claude',{error:Object.assign(Error('SECRET'),{code:'SECRET'})},original)
  assert.equal(next.attempts.length,2)
  assert.equal(next.provider,'claude')
  assert.equal(next.cause,'unknown')
  assert.doesNotMatch(JSON.stringify(next),/SECRET/)
})

test('Guia · distingue esforço não confirmado de um modelo sem opções e protege a conta',()=>{
  assert.throws(()=>confirmedEfforts(undefined))
  assert.throws(()=>confirmedEfforts({efforts:undefined}))
  assert.deepEqual(confirmedEfforts({efforts:[]}).efforts,[])
  const issue=catalogFailure('codex',new ApplicationError({code:'codexCatalogAuth',args:['SECRET']}))
  assert.equal(issue.cause,'signIn')
  assert.doesNotMatch(JSON.stringify(issue),/SECRET/)
  assert.equal(catalogFailure('codex',Error('SECRET'),issue).attempts.length,2)
})

test('Guia · detecção parcial identifica o cliente com falha e conserva os agentes disponíveis',()=>{
  const input={environmentId:'test',generation:12,status:'failed',
    clients:[{id:'codex',status:'ready'},{id:'copilot',status:'failed'}]}
  const inventory=checkedInventory(input,'test')
  assert.equal(inventory.clients[0].status,'ready')
  const issue=detectionIssue('providers.detect',{inventory})
  assert.equal(issue?.provider,'copilot')
  const status=detectionIssue('providers.status',{error:Error('SECRET /private')},issue)
  assert.equal(status?.attempts.length,2)
  assert.doesNotMatch(JSON.stringify(status),/SECRET|private/)
  assert.equal(detectionIssue('providers.detect',{inventory:{...inventory,status:'checked',clients:[inventory.clients[0]]}},status),undefined)
  for(const reply of [null,{}, {...input,environmentId:'other'}, {...input,clients:[...input.clients,input.clients[0]]},
    {...input,clients:[{id:'SECRET',status:'ready'}]}])assert.throws(()=>checkedInventory(reply,'test'))
})

test('Guia · tempo esgotado permite nova detecção sem aguardar a consulta perdida',async()=>{
  await assert.rejects(checkAgents(new Promise(()=>{}),1),error=>error instanceof Error&&'code' in error&&error.code==='ETIMEDOUT')
  assert.equal(await checkAgents(Promise.resolve(12),1000),12)
})

test('Guia · confirmação de preferência inclui todas as mudanças e remoções da mesma operação',()=>{
  const before='{"model":"a","effort":"low"}',next='{"model":"b"}'
  assert.equal(confirmedPreference('{"model":"b","effort":"low"}',before,next,'model'),false)
  assert.equal(confirmedPreference('{"model":"b","other":1}',before,next,'model'),true)
  assert.equal(confirmedPreference('{"model":"b"}',before,'{"model":"b","effort":"high"}','model'),false)
  assert.equal(confirmedPreference('{"mirai.locale":"pt-BR"}','{}','{"mirai.locale":"en"}','mirai.locale'),false)
})

test('Guia de acesso · recusa ao reduzir acesso preserva o modo amplo até a confirmação',async()=>{
  const base='{"mirai.sessions.accessMode":"full-access"}'
  const ask='ask-for-approval'
  let writes=0,disk=base
  const api={
    savePreferenceFile:async()=>{writes++;throw Object.assign(Error('SECRET'),{code:'EACCES'})},
    openPreferences:async()=>({settings:disk,keys:'[]'}),
  }
  const first=await saveGuideAccess(api,base,ask)
  assert.equal(first.issue?.outcome,'unchanged')
  assert.equal(first.settings,base)
  assert.equal(first.issue?.cause,'EACCES')
  assert.doesNotMatch(JSON.stringify(first.issue),/SECRET/)
  disk='{"mirai.sessions.accessMode":"ask-for-approval"}'
  const confirmed=await saveGuideAccess(api,base,ask,first.issue)
  assert.deepEqual(confirmed,{settings:disk})
  assert.equal(writes,1)
})

test('Guia de acesso · reconferência, mudança concorrente e resposta perdida não repetem ampliação',async()=>{
  const base='{"mirai.sessions.accessMode":"ask-for-approval"}'
  const mode='full-access'
  let writes=0,disk=base,offline=true
  const api={
    savePreferenceFile:async()=>{writes++;throw Error('SECRET')},
    openPreferences:async()=>{
      if(offline)throw Error('SECRET')
      return {settings:disk,keys:'[]'}
    },
  }
  const uncertain=await saveGuideAccess(api,base,mode)
  assert.equal(uncertain.issue?.outcome,'unknown')
  assert.equal(uncertain.settings,undefined)
  offline=false
  const refused=await saveGuideAccess(api,base,mode,uncertain.issue)
  assert.equal(refused.issue?.outcome,'unchanged')
  disk='{"mirai.sessions.accessMode":"ask-for-approval","editor.fontSize":16}'
  const changed=await saveGuideAccess(api,base,mode,refused.issue)
  assert.equal(changed.issue?.outcome,'changed')
  assert.equal(changed.settings,disk)
  disk='{"mirai.sessions.accessMode":"bad-mode"}'
  assert.equal((await saveGuideAccess(api,base,mode,changed.issue)).issue?.outcome,'unknown')
  assert.equal(writes,1)
  const lost=await saveGuideAccess({...api,savePreferenceFile:async(_doc,_base,next)=>{
    writes++
    disk=next
    throw Error('SECRET')
  }},base,mode)
  assert.deepEqual(lost,{settings:disk})
  assert.equal(writes,2)
})

test('Guia · só confirma projetos do ambiente ativo após encontrar todas as pastas',()=>{
  const row={id:'id',environmentId:'local',name:'Portal',path:'/private',reference:'main',workspaces:[]}
  assert.throws(()=>guideProjects([row],'other'))
  assert.throws(()=>guideProjects([row,row],'local'))
  assert.throws(()=>guideProjects([row],'local',['/private','/missing']))
  assert.throws(()=>guideProjects(null,'local'))
  assert.deepEqual(guideProjects([row],'local',['/private']),[row])
  const issue=guideCatalogFailure(Object.assign(Error('/private'),{code:'EACCES'}))
  assert.equal(issue.cause,'EACCES')
  assert.doesNotMatch(JSON.stringify(issue),/private/)
})

const emptyProject={path:'/repo',name:'Repo',branches:[],defaultBranch:'',current:'inicio',initialSelection:'selection'}
const startedProject={path:'/repo',name:'Repo',branches:['inicio'],defaultBranch:'inicio',current:'inicio'}

test('Clone vazio seleciona a branch confirmada depois da escrita explícita',async()=>{
  const entry=await prepareFolder(async()=>emptyProject,'test','/repo')
  assert.equal(entry.initialSelection,'selection')
  const calls:Command[]=[]
  const ready=await createInitialCommit(async request=>{
    calls.push(request)
    return request.action==='project.branches'?startedProject:{commit:'local'}
  },'test',entry)
  assert.deepEqual(calls.map(item=>item.action),['project.initialCommit','project.branches'])
  assert.deepEqual(calls[0].payload,{path:'/repo',initialSelection:'selection'})
  assert.equal(ready.reference,'inicio')
  assert.equal(ready.issue,undefined)
  assert.equal(ready.initialSelection,undefined)
})

test('Clone vazio relê a pasta após commit externo sem gravar',async()=>{
  const entry=await prepareFolder(async()=>emptyProject,'test','/repo')
  const calls:string[]=[]
  const ready=await prepareFolder(async request=>{
    calls.push(request.action)
    return startedProject
  },'test',entry.path,entry)
  assert.deepEqual(calls,['project.branches'])
  assert.equal(ready.reference,'inicio')
  assert.equal(ready.initialSelection,undefined)
})

test('Clone vazio verifica resposta perdida antes de permitir nova escrita',async()=>{
  const entry=await prepareFolder(async()=>emptyProject,'test','/repo')
  const calls:string[]=[]
  const offline=async(request:Command):Promise<Data>=>{
    calls.push(request.action)
    throw Error('SECRET')
  }
  const pending=await createInitialCommit(offline,'test',entry)
  assert.deepEqual(calls,['project.initialCommit','project.branches'])
  assert.ok(pending.issue)
  assert.equal(pending.initialSelection,undefined)
  assert.doesNotMatch(JSON.stringify(pending.issue),/SECRET/)
  const ready=await createInitialCommit(async request=>{
    calls.push(request.action)
    return startedProject
  },'test',pending)
  assert.deepEqual(calls,['project.initialCommit','project.branches','project.branches'])
  assert.equal(ready.reference,'inicio')
  assert.equal(ready.issue,undefined)
})

test('Guia de projetos · pastas repetidas e branches removidas exigem uma nova seleção válida',async()=>{
  assert.deepEqual(selectedFolders(['/a','/a','/b'],new Set(['/b'])),['/a'])
  assert.throws(()=>selectedFolders(['/a',null],new Set()))
  const repo={name:'Repo',path:'/repo',branches:['main'],defaultBranch:'main'}
  const previous={...repo,reference:'old'}
  const refreshed=await prepareFolder(async()=>repo,'test',repo.path,previous)
  assert.equal(refreshed.reference,'')
  const empty=await prepareFolder(async()=>({...repo,branches:[],defaultBranch:''}),'test',repo.path)
  assert.equal(empty.issue?.cause,'noBranchesAvailable')
  const refused=await prepareFolder(async()=>{throw Error('SECRET /private')},'test',repo.path)
  assert.doesNotMatch(JSON.stringify(refused.issue),/SECRET|private/)
})

test('Guia de projetos · resposta perdida só confirma a mesma referência e não repete o cadastro',async()=>{
  const entry={name:'Repo',path:'/repo',branches:['main'],reference:'main'}
  const saved={...entry,...env,id:'project',workspaces:[]}
  let writes=0,reference:string|undefined
  const call=async(request:Command)=>{
    if(request.action==='project.save'){writes++;throw Error('SECRET')}
    assert.equal(request.action,'catalog.list')
    if(!reference)throw Error('SECRET')
    return {projects:[{...saved,reference}]}
  }
  const uncertain=await registerFolder(call,'test',entry)
  assert.equal(uncertain?.issue?.outcome,'unknown')
  assert.doesNotMatch(JSON.stringify(uncertain?.issue),/SECRET|repo/)
  reference='other'
  const changed=await registerFolder(call,'test',uncertain!)
  assert.equal(changed?.issue?.outcome,'changed')
  reference='main'
  assert.equal(await registerFolder(call,'test',changed!),null)
  assert.equal(writes,1)
})

test('Guia de projetos · uma nova tentativa confirmada reutiliza a mesma operação e protege a branch',async()=>{
  const entry={name:'Repo',path:'/repo',branches:['main'],reference:'main'}
  const ids:string[]=[]
  const call=async(request:Command)=>{
    if(request.action==='catalog.list')return {projects:[]}
    assert.equal(request.payload.registerOnly,true)
    ids.push(request.operationId)
    if(ids.length===1)throw Error('SECRET')
    return {id:'project'}
  }
  const refused=await registerFolder(call,'test',entry)
  assert.equal(refused?.issue?.outcome,'unchanged')
  assert.equal(await registerFolder(call,'test',refused!),null)
  assert.equal(ids.length,2)
  assert.equal(ids[0],ids[1])
})

test('Configuração de agentes · outra conexão, consulta recusada e ausência exigem nova confirmação',async()=>{
  const trace:string[]=[]
  let status:'busy'|'failed'|'none'='busy',starts=0
  const call=async(request:Command)=>{
    trace.push(request.action)
    if(request.action==='providers.login'){
      if(++starts===1)throw new ApplicationError({code:'operationInProgress',args:['SECRET']})
      return {operationId:request.operationId}
    }
    if(status==='failed')throw Object.assign(Error('SECRET'),{code:'SECRET'})
    return {state:status}
  }
  const refused=await openAgentLogin(call,env,'codex')
  assert.ok('issue' in refused)
  assert.equal(refused.issue.outcome,'unavailable')
  assert.deepEqual(trace,['providers.login'])
  const blocked=await openAgentLogin(call,env,'codex',refused)
  assert.ok('issue' in blocked)
  assert.equal(blocked.issue.outcome,'unavailable')
  status='failed'
  const uncertain=await openAgentLogin(call,env,'codex',blocked)
  assert.ok('issue' in uncertain)
  assert.equal(uncertain.issue.outcome,'unknown')
  status='none'
  const absent=await openAgentLogin(call,env,'codex',uncertain)
  assert.ok('issue' in absent)
  assert.equal(absent.issue.outcome,'unchanged')
  assert.doesNotMatch(JSON.stringify(absent.issue),/SECRET|operationId/)
  assert.equal(starts,1)
  const started=await openAgentLogin(call,env,'codex',absent)
  assert.ok('operationId' in started)
  assert.equal(started.operationId,refused.request.operationId)
  assert.deepEqual(trace.slice(-2),['providers.loginStatus','providers.login'])
  assert.equal(starts,2)
})

test('Configuração de agentes · resposta perdida só recupera login da própria conexão',async()=>{
  const calls:Command[]=[]
  const result=await openAgentLogin(async request=>{
    calls.push(request)
    if(request.action==='providers.login')throw Error('SECRET')
    return {state:'owned',operationId:'session'}
  },env,'claude')
  assert.deepEqual(result,{operationId:'session'})
  assert.deepEqual(calls.map(item=>item.action),['providers.login','providers.loginStatus'])
  assert.deepEqual(calls[1].payload,{provider:'claude',operationId:calls[0].operationId})
  const invalid=await openAgentLogin(async()=>({state:'owned',operationId:''}),env,'claude')
  assert.ok('issue' in invalid)
  assert.equal(invalid.issue.outcome,'unknown')
  assert.equal(invalid.issue.cause,'invalidResponse')
})

test('Terminal de login · posição consistente, truncamento explícito e resposta inválida',()=>{
  const page={status:'running',inputReady:true,cursor:8,output:'abc'}
  assert.equal(loginView(page,5).cursor,8)
  assert.equal(loginView({...page,truncated:true},0).output,'abc')
  for(const changes of [{cursor:6},{cursor:9},{cursor:-1},{output:[]},{inputReady:undefined},{truncated:true},
    {lastInputId:42},{status:'SECRET'}]){
    assert.throws(()=>loginView({...page,...changes},5),ApplicationError)
  }
})

test('Terminal de login · verificação incerta não repete fechamento nem afeta login substituto',async()=>{
  const trace:string[]=[]
  let state:Data|undefined
  const call=async(request:Command)=>{
    trace.push(request.action)
    assert.equal(request.payload.operationId,'SECRET')
    if(!state||request.action==='providers.loginClose')throw Object.assign(Error('SECRET'),{code:'SECRET'})
    return state
  }
  const uncertain=await closeLogin(call,env,'codex','SECRET')
  assert.equal(uncertain?.outcome,'unknown')
  assert.doesNotMatch(JSON.stringify(uncertain),/SECRET/)
  state={state:'owned',operationId:'SECRET'}
  const confirmed=await closeLogin(call,env,'codex','SECRET',uncertain)
  assert.equal(confirmed?.outcome,'unchanged')
  assert.deepEqual(trace,['providers.loginClose','providers.loginStatus','providers.loginStatus'])
  state={state:'none'}
  assert.equal(await closeLogin(call,env,'codex','SECRET',confirmed),undefined)
  assert.deepEqual(trace.slice(-2),['providers.loginClose','providers.loginStatus'])
  for(const replacement of [{state:'busy'},{state:'owned',operationId:'new'}]){
    state=replacement
    assert.equal(await closeLogin(call,env,'codex','SECRET',uncertain),undefined)
  }
  assert.equal(trace.filter(action=>action==='providers.loginClose').length,2)
})

test('Catálogo de projetos · ignora pré-carga atrasada e mantém a última lista ao recusar uma atualização',async()=>{
  const projects=[{id:'project',environmentId:'env',path:'SECRET',reference:'main',name:'Project',workspaces:[]}]
  let calls=0,release!:()=>void
  const delay=new Promise<void>(resolve=>{release=resolve})
  const catalog=createProjectCatalog('env',async environment=>{
    assert.equal(environment,'env')
    if(++calls===1){await delay;return []}
    if(calls===3)throw Object.assign(Error('SECRET'),{code:'EACCES'})
    return projects
  })
  const old=catalog.refresh()
  await catalog.refresh()
  release()
  await old
  assert.equal(catalog.get().projects,projects)
  await catalog.refresh()
  assert.equal(catalog.get().issue?.cause,'EACCES')
  assert.equal(catalog.get().registered,false)
  assert.equal(catalog.get().projects,projects)
  assert.doesNotMatch(JSON.stringify(catalog.get().issue),/SECRET/)
  await catalog.refresh()
  assert.equal(catalog.get().issue,undefined)
})

test('Catálogo de projetos · mantém cadastro pendente até confirmar a leitura e descarta respostas de outro contexto',async()=>{
  const expected=['SECRET']
  let calls=0,completed=0
  const catalog=createProjectCatalog('env',async (_,paths)=>{
    calls++
    assert.deepEqual(paths,expected)
    if(calls<3)throw Error('SECRET')
    return [{id:'project',environmentId:'env',path:'SECRET',reference:'main',name:'Project',workspaces:[]}]
  })
  await catalog.refresh({paths:expected,complete:()=>{completed++}})
  catalog.retry()
  catalog.retry()
  await Promise.resolve()
  assert.equal(calls,2)
  assert.equal(catalog.get().registered,true)
  assert.equal(catalog.get().issue?.attempts.length,2)
  assert.equal(completed,0)
  await catalog.refresh()
  assert.equal(completed,1)
  assert.equal(catalog.get().issue,undefined)
  assert.equal(catalog.get().registered,false)
  const late=catalog.refresh({paths:expected,complete:()=>{completed++}})
  catalog.dispose()
  await late
  assert.equal(completed,1)
})

test('Cadastro local · reabrir em outra tela recupera a dúvida sem repetir a gravação',async()=>{
  const registry=createFolderRegistry()
  const entry={path:'/SECRET',name:'SECRET',reference:'topic',branches:['main','topic']}
  const trace:Command[]=[]
  let online=false
  const call=async(request:Command)=>{
    trace.push(request)
    if(!online)throw Object.assign(Error('SECRET'),{code:'EACCES'})
    return {projects:[{...entry,id:'1',environmentId:'local',workspaces:[]}]}
  }
  const uncertain=await registry.save(call,'local',entry)
  assert.equal(uncertain?.issue?.outcome,'unknown')
  assert.doesNotMatch(JSON.stringify(uncertain?.issue),/SECRET|topic/)
  assert.equal(registry.entries('other').length,0)
  const [resumed]=registry.entries('local')
  assert.equal(resumed?.reference,'topic')
  assert.equal(resumed.request?.payload.registerOnly,true)
  online=true
  assert.equal(await registry.save(call,'local',resumed),null)
  assert.equal(registry.entries('local').length,0)
  assert.deepEqual(trace.map(request=>request.action),['project.save','catalog.list','catalog.list'])
})

test('Cadastro local · cadastro concorrente com outra branch nunca é sobrescrito',async()=>{
  const registry=createFolderRegistry()
  const entry={path:'/clone',name:'clone',reference:'main',branches:['main','other']}
  let writes=0
  const call=async(request:Command)=>{
    if(request.action==='project.save'){
      writes++
      throw Object.assign(Error('SECRET'),{code:'invalidProject'})
    }
    return {projects:[{...entry,id:'1',environmentId:'env',reference:'other',workspaces:[]}]}
  }
  const changed=await registry.save(call,'env',entry)
  assert.ok(changed)
  assert.equal(changed.issue?.outcome,'changed')
  const again=await registry.save(call,'env',changed)
  assert.equal(again?.issue?.outcome,'changed')
  assert.equal(again?.reference,'main')
  assert.equal(writes,1)
})

test('Clone local · uma branch removida mantém alternativas sem escolher outra automaticamente',async()=>{
  const project={id:'one',name:'SECRET',path:'/private',environmentId:'env',reference:'main',workspaces:[]}
  const reply={path:project.path,branches:['main','other']}
  const calls:Command[]=[]
  const removed=await readProjectBranches(async request=>{calls.push(request);return reply},project,'topic')
  assert.deepEqual(calls.map(request=>request.action),['project.branches'])
  assert.deepEqual(calls[0].payload,{projectId:project.id,path:project.path})
  assert.equal(removed.issue?.cause,'projectBranchUnavailable')
  assert.equal(removed.reference,'')
  assert.deepEqual(removed.branches,['main','other'])
  assert.doesNotMatch(JSON.stringify(removed.issue),/SECRET|private|topic/)
  const restored=await readProjectBranches(async()=>({...reply,branches:['topic','main']}),project,'topic',removed.issue)
  assert.equal(restored.reference,'topic')
  assert.equal(restored.issue,undefined)
  const redirected=await readProjectBranches(async()=>({...reply,path:'/elsewhere'}),project,'main')
  assert.equal(redirected.issue?.cause,'enterTheGitCloneRoot')
  assert.equal(redirected.reference,'')
  for(const branches of [undefined,['main','main'],[''],['main',false]]){
    const malformed=await readProjectBranches(async()=>({...reply,branches}),project,'main')
    assert.equal(malformed.issue?.cause,'invalidResponse')
    assert.equal(malformed.reference,'')
  }
})

test('Clone local · validação recusada identifica o projeto e preserva o diagnóstico sem argumentos',()=>{
  const first={id:'one',name:'SECRET',path:'/private',environmentId:'env',reference:'main',workspaces:[]}
  const second={...first,id:'two',name:'other',path:'/second'}
  const selection=[{projectId:first.id,reference:'topic'},{projectId:second.id,reference:'main'}]
  for(const operation of ['workspace.create','workspace.addProjects'] as const){
    const failure=branchRejection(operation,new ApplicationError({code:'projectBranchUnavailable',args:['SECRET','topic']}),[first,second],selection)
    assert.deepEqual([...failure?.keys()??[]],['one'])
    assert.equal(failure?.get('one')?.operation,operation)
    assert.doesNotMatch(JSON.stringify(failure?.get('one')),/SECRET|private|topic/)
    assert.equal(branchRejection(operation,Error('unknown'),[first,second],selection),undefined)
  }
})

test('Detalhes do projeto · dados incompletos não simulam sincronização ou tag válida',()=>{
  const project={id:'id',environmentId:'env',name:'project',path:'/project',reference:'main',workspaces:[]}
  const data={path:project.path,head:'a'.repeat(40),busy:false,branches:['main'],current:'main',changes:0,upstream:'',tag:'v1'}
  assert.equal(checkedDetails(data,project).tag,'v1')
  const partial=checkedDetails({...data,unavailable:['changes','fetchedAt','upstream','remote','tag']},project)
  assert.equal(partial.tag,'')
  assert.ok(partial.unavailable?.includes('changes'))
  assert.equal(checkedDetails({...data,branches:['other']},project).tag,'')
  for(const changes of [{path:'/redirected'},{changes:-2},{branches:['main','main']},{fetchedAt:Infinity},
    {upstream:'origin/main'},{remote:{host:'github.com',url:'javascript:secret'}}])assert.throws(()=>checkedDetails({...data,...changes},project))
})

test('Detalhes do projeto · verificar a branch padrão nunca grava de novo ou substitui uma decisão concorrente',async()=>{
  const project={id:'id',environmentId:'env',name:'SECRET',path:'/private',reference:'main',workspaces:[]}
  let catalog:Data|undefined
  const trace:Command[]=[]
  const call=async(request:Command)=>{
    trace.push(request)
    if(!catalog||request.action==='project.save')throw Error('SECRET')
    return catalog
  }
  const pending=await changeDefaultBranch(call,project,'new')
  assert.ok(pending)
  assert.equal(pending.issue.outcome,'unknown')
  assert.doesNotMatch(JSON.stringify(pending.issue),/SECRET|private/)
  assert.deepEqual(trace[0].payload,{projectId:'id',path:'/private',reference:'new',previousReference:'main'})
  catalog={projects:[{...project,reference:'new',id:'replacement'}]}
  const replaced=await changeDefaultBranch(call,project,'',pending)
  assert.equal(replaced?.issue.outcome,'changed')
  assert.equal(replaced?.issue.cause,'unknownProject')
  catalog={projects:[{...project,reference:'other'}]}
  assert.equal((await changeDefaultBranch(call,project,'',pending))?.issue.outcome,'changed')
  catalog={projects:[{...project,reference:'new'}]}
  assert.equal(await changeDefaultBranch(call,project,'',pending),undefined)
  assert.equal(trace.filter(request=>request.action==='project.save').length,1)
})

test('Detalhes do projeto · perda de confirmação do editor não abre outra janela',async()=>{
  const project={id:'id',environmentId:'env',name:'SECRET',path:'/private',reference:'main',workspaces:[]}
  let launches=0
  const result=await launchProjectEditor(async()=>{launches++;throw Error('SECRET')},project)
  assert.equal(launches,1)
  assert.equal(result?.outcome,'unknown')
  assert.doesNotMatch(JSON.stringify(result),/SECRET|private/)
  const refused=await launchProjectEditor(async()=>{throw Object.assign(Error('SECRET'),{code:'vsCodeWasNotFoundInTheActivity'})},project)
  assert.equal(refused?.outcome,'unchanged')
})

test('Sincronização · resposta perdida só consulta o recibo e jamais repete Git',async()=>{
  const project={id:'id',environmentId:'env',name:'SECRET',path:'/private',reference:'main',workspaces:[]}
  const info={path:project.path,head:'a'.repeat(40),busy:false,branches:['main'],current:'main',changes:0,
    upstream:'origin/main',ahead:0,behind:1,tag:''}
  const calls:Command[]=[]
  let state='offline'
  const call=async(request:Command)=>{
    calls.push(request)
    if(state==='offline')throw Object.assign(Error('SECRET'),{code:'serviceDisconnected'})
    return {...info,syncState:state,busy:state==='running'}
  }
  const result=await synchronize(call,project,info,'project.pull')
  assert.ok(result.failure)
  assert.equal(result.failure.issue.outcome,'unknown')
  assert.equal(calls[0].payload.expectedHead,info.head)
  assert.equal(calls[0].payload.expectedCurrent,info.current)
  assert.equal(calls[0].payload.expectedUpstream,info.upstream)
  assert.equal(calls[1].payload.syncOperationId,calls[0].operationId)
  assert.doesNotMatch(JSON.stringify(result.failure.issue),/SECRET|private|origin|aaaaaaaa/)
  state='running'
  const running=await verifySync(call,project,result.failure)
  assert.equal(running.failure?.issue.cause,'operationInProgress')
  assert.equal(running.failure?.reviewed,false)
  state='unknown'
  for(let i=0;i<10;i++){
    const expired=await verifySync(call,project,result.failure)
    assert.equal(expired.failure?.issue.cause,'noReceipt')
    assert.equal(expired.failure?.issue.outcome,'unknown')
    assert.equal(expired.failure?.reviewed,true)
    assert.equal(calls.at(-1)?.payload.syncOperationId,calls[0].operationId)
  }
  state='completed'
  const completed=await verifySync(call,project,result.failure)
  assert.equal(completed.failure,undefined)
  assert.equal(completed.info?.head,info.head)
  assert.equal(calls.filter(item=>item.action!=='project.details').length,1)
})

test('Sincronização · revisão alterada, divergência e edição local exigem revisão antes de outro pull',async()=>{
  const project={id:'id',environmentId:'env',name:'project',path:'/project',reference:'main',workspaces:[]}
  const info={path:project.path,head:'a'.repeat(40),busy:false,branches:['main'],current:'main',changes:1,
    upstream:'origin/main',ahead:0,behind:1,tag:''}
  const calls:Command[]=[]
  let changes:Data={}
  const call=async(request:Command)=>{
    calls.push(request)
    if(request.action!=='project.details')throw Object.assign(Error('SECRET'),{code:'remoteGitFailed'})
    return {...info,...changes,syncState:'failed'}
  }
  const result=await synchronize(call,project,info,'project.pull')
  assert.ok(result.failure)
  assert.equal(result.failure.issue.outcome,'unchanged')
  for(const update of [{head:'b'.repeat(40)},{current:'work'},{upstream:'other/main'},{changes:2},{ahead:2}]){
    changes=update
    const changed=await verifySync(call,project,result.failure)
    assert.equal(changed.failure?.issue.outcome,'changed')
    assert.ok(changed.failure)
    await synchronize(call,project,info,'project.pull',changed.failure)
  }
  assert.equal(calls.filter(item=>item.action==='project.pull').length,1)
  changes={}
  const second=await synchronize(call,project,info,'project.pull',result.failure)
  assert.equal(second.failure?.issue.outcome,'unchanged')
  assert.equal(calls.filter(item=>item.action==='project.pull').length,2)
  assert.notEqual(second.failure?.request.operationId,result.failure.request.operationId)
})

test('Pull requests · apenas uma lista válida do repositório escolhido pode virar conteúdo ou estado vazio',()=>{
  const origin='https://github.com/owner/project'
  const row={number:42,title:'Title',branch:'main',author:'user',url:origin+'/pull/42',draft:false,updatedAt:123456}
  assert.deepEqual(checkedPulls([],origin),[])
  assert.deepEqual(checkedPulls([{...row,extra:'SECRET'}],origin),[row])
  for(const item of [null,{},[row,row],[{...row,updatedAt:-1}],[{...row,draft:1}],[{...row,number:41}],
    [{...row,url:'https://example.invalid/pull/42'}],[{...row,url:row.url+'?token=SECRET'}],[{...row,url:origin+'/pull/../42'}]]){
    assert.throws(()=>checkedPulls(item,origin),ApplicationError)
  }
  assert.throws(()=>checkedPulls([],'https://github.com/owner/..'),ApplicationError)
  assert.throws(()=>checkedPulls([row],origin+'-new'),ApplicationError)
})

test('Pull requests · perde acesso ou muda a origem sem exibir lista antiga ou erro bruto',()=>{
  const cached=[{number:42,title:'SECRET',branch:'review',author:'user',url:'https://github.com/owner/project/pull/42',draft:true,updatedAt:123456}]
  assert.equal(retainedPulls(cached,'pullsUnavailable'),cached)
  assert.equal(retainedPulls([],'pullsUnavailable'),undefined)
  for(const code of ['projectPullsDenied','githubSignIn','theOriginRemoteIsNotOnGithub','unknownProject','githubOriginMissing','invalidResponse']){
    const issue=pullsFailure(Object.assign(Error('SECRET'),{code,args:['SECRET']}))
    assert.equal(issue.cause,code)
    assert.doesNotMatch(JSON.stringify(issue),/SECRET|github\.com/)
    assert.equal(retainedPulls(cached,code),undefined)
    assert.equal(originChanged(code),['theOriginRemoteIsNotOnGithub','unknownProject','githubOriginMissing'].includes(code))
  }
})

test('Remoção de cadastro · só consulta após resposta perdida e não remove o novo cadastro no mesmo caminho',async()=>{
  const project={id:'before',environmentId:'env',path:'/SECRET',name:'SECRET',reference:'main',workspaces:[]}
  const calls:Command[]=[]
  const call=async(request:Command)=>{
    calls.push(request)
    throw Object.assign(Error('SECRET'),{code:'serviceDisconnected'})
  }
  const offline=async()=>{throw Object.assign(Error('SECRET'),{code:'EACCES'})}
  const pending=await removeRegistration(call,offline,project)
  assert.equal(pending?.outcome,'unknown')
  assert.deepEqual(calls[0].payload,{projectId:project.id,path:project.path})
  assert.doesNotMatch(JSON.stringify(pending),/SECRET|before|main/)
  const uncertain=await removeRegistration(call,offline,project,pending)
  assert.equal(uncertain?.outcome,'unknown')
  const replacement=await reviewRemoval(async()=>[{...project,id:'after'}],project,uncertain)
  assert.equal(replacement,undefined)
  assert.equal(calls.length,1)
  const confirmed=await removeRegistration(async()=>({removed:true}),offline,project)
  assert.equal(confirmed?.cause,'EACCES')
  assert.equal(confirmed?.outcome,'changed')
  assert.equal(await removeRegistration(call,async()=>[],project,confirmed),undefined)
  assert.equal(calls.length,1)
})

test('Remoção de cadastro · todos os vínculos impedem remoção, inclusive atividades fora da janela',async()=>{
  const project={id:'id',environmentId:'env',path:'/private',name:'SECRET',reference:'main',workspaces:[]}
  let requests=0
  const call=async()=>{
    requests++
    throw Object.assign(Error('SECRET'),{code:'projectInUseOne'})
  }
  const linked={...project,workspaces:['hidden','archived']}
  const known=await removeRegistration(call,async()=>[linked],linked)
  assert.equal(known?.cause,'projectInUseMany')
  assert.equal(requests,0)
  const stale=await removeRegistration(call,async()=>[linked],project)
  assert.equal(stale?.outcome,'unavailable')
  assert.equal(stale?.cause,'projectInUseMany')
  const free=await reviewRemoval(async()=>[project],project,stale)
  assert.equal(free?.outcome,'unchanged')
  assert.equal(requests,1)
  assert.doesNotMatch(JSON.stringify(free),/hidden|archived|private|SECRET/)
})

test('Remoção de cadastro · uma verificação indisponível não duplica o aviso no catálogo',async()=>{
  const project={id:'id',environmentId:'env',path:'/private',name:'local',reference:'main',workspaces:['hidden']}
  const catalog=createProjectCatalog('env',async()=>{throw Object.assign(Error('SECRET'),{code:'EACCES'})})
  const issue=await reviewRemoval(catalog.reviewRemoval,project)
  assert.equal(issue?.operation,'catalog.list')
  assert.equal(issue?.cause,'EACCES')
  assert.equal(catalog.get().issue,undefined)
  assert.equal(catalog.get().busy,false)
})

test('Nova atividade · prévia inválida e confirmação de outro ambiente não autorizam abertura',async()=>{
  const request=command('workspace.create',{environmentId:'A'},{title:'local'})
  await assert.rejects(previewPath(async()=>({path:null}),'A','local'),ApplicationError)
  const result=await resolveCreation(async()=>({status:'created',result:{target:{environmentId:'B',workspaceId:'1'},path:'/secret'}}),
    request,{state:'running',cause:'operationInProgress'})
  assert.deepEqual(result,{state:'unknown',cause:'invalidResponse'})
})

test('Nova atividade · resposta perdida só consulta o recibo até confirmar a reserva',async()=>{
  const request=command('workspace.create',{environmentId:'A'},{title:'local',selection:[{projectId:'p',reference:'main'}]})
  const writes:Command[]=[]
  let status='unknown'
  const send=async(req:Command)=>{
    if(req.action==='workspace.create'){writes.push(req);throw Object.assign(Error('SECRET'),{code:'EACCES'})}
    assert.equal(req.action,'workspace.created')
    assert.deepEqual(req.payload,{operationId:request.operationId,payload:request.payload})
    assert.deepEqual(req.target,request.target)
    if(status==='unknown')throw Error('SECRET')
    return {status}
  }
  const lost=await resolveCreation(send,request)
  assert.deepEqual(lost,{state:'unknown',cause:'unknown'})
  assert.ok('state' in lost)
  status='running'
  const running=await resolveCreation(send,request,lost)
  assert.ok('state' in running&&running.state==='running')
  status='pending'
  const reserved=await resolveCreation(send,request,running)
  assert.ok('state' in reserved&&reserved.state==='pending')
  assert.deepEqual(writes,[request])
  const target={environmentId:'A',workspaceId:'1'}
  const result=await resolveCreation(async req=>{writes.push(req);return {target,path:'/secret'}},request,reserved)
  assert.deepEqual(writes,[request,request])
  assert.deepEqual(result,{target})
})

test('Acesso à pasta · consultas simultâneas do mesmo destino compartilham o teste e a próxima tentativa é nova',async()=>{
  const root={environmentId:'A'}
  const workspace={...root,workspaceId:'work'}
  const worktree={...workspace,projectId:'p',worktreeId:'tree'}
  const calls:Command[]=[]
  const check=accessChecks(async req=>{
    calls.push(req)
    if(req.target.worktreeId&&calls.length===3)throw Object.assign(Error('SECRET'),{code:'removeProbeFailed'})
    return {path:'/example',writable:true}
  })
  const first=check(root)
  assert.equal(first,check({...root}))
  const [,activity,project]=await Promise.all([first,check(workspace),check(worktree)])
  assert.deepEqual(activity,{path:'/example'})
  assert.ok('issue' in project)
  assert.equal(project.issue.outcome,'changed')
  assert.doesNotMatch(JSON.stringify(project.issue),/SECRET|tree/)
  assert.deepEqual(await check(worktree,project.issue),{path:'/example'})
  assert.deepEqual(calls.map(req=>req.target),[root,workspace,worktree,worktree])
  assert.equal(new Set(calls.map(req=>req.operationId)).size,4)
})

test('Acesso à pasta · resposta parcial não confirma escrita e diagnóstico limita o histórico',async()=>{
  const root={environmentId:'A'}
  for(const reply of [{path:'/secret'}, {writable:true,path:''}, {path:'/secret',writable:false}]){
    const result=await accessChecks(async()=>reply)(root)
    assert.ok('issue' in result)
    assert.equal(result.issue.cause,'invalidResponse')
    assert.equal(result.issue.outcome,'unknown')
    assert.doesNotMatch(JSON.stringify(result.issue),/secret/)
  }
  let report=probeFailure('createProbeFailed')
  for(let i=0;i<15;i++)report=probeFailure('writeProbeFailed',report)
  assert.equal(report.attempts.length,8)
  assert.equal(report.cause,'writeProbeFailed')
})

test('Nome da atividade · consulta o valor atual sem sobrescrever alterações de outra janela',async()=>{
  const target={environmentId:'A',workspaceId:'W'}
  const request=command('workspace.rename',target,{title:'draft',previousTitle:'original'})
  for(const title of ['original','different','draft']){
    const calls:string[]=[]
    const result=await resolveRename(async req=>{
      assert.deepEqual(req.target,target)
      calls.push(req.action)
      if(req.action==='workspace.rename')throw Object.assign(Error('SECRET'),{code:'invalidTitle'})
      return {title}
    },request)
    assert.deepEqual(calls,['workspace.rename','workspace.name'])
    if(title==='draft'){assert.deepEqual(result,{saved:true});continue}
    assert.ok('issue' in result)
    assert.equal(result.issue.outcome,title==='original'?'unchanged':'changed')
    assert.equal(result.current,title)
    assert.equal(result.issue.cause,'invalidTitle')
    assert.doesNotMatch(JSON.stringify(result.issue),/SECRET|original|different|draft/)
  }
})

test('Nome da atividade · resposta inválida e verificação recusada só permitem consultar outra vez',async()=>{
  const request=command('workspace.rename',{environmentId:'A',workspaceId:'W'},{title:'draft',previousTitle:'original'})
  const calls:string[]=[]
  const result=await resolveRename(async req=>{
    calls.push(req.action)
    if(req.action==='workspace.rename')return {title:' '}
    throw Object.assign(Error('SECRET'),{code:'serviceDisconnected'})
  },request)
  assert.ok('issue' in result)
  assert.equal(result.issue.outcome,'unknown')
  assert.equal(result.issue.cause,'serviceDisconnected')
  const verified=await resolveRename(async req=>{calls.push(req.action);return {title:'draft'}},request,result.issue)
  assert.deepEqual(calls,['workspace.rename','workspace.name','workspace.name'])
  assert.deepEqual(verified,{saved:true})
})

test('Gerenciar projetos · preserva seleção e lista se a inclusão perder resposta e a verificação falhar',async()=>{
  const target={environmentId:'env',workspaceId:'w'}
  const before={projectId:'a',name:'a',reference:'main',worktreeId:'a1',state:'Pronta'}
  const selected={projectId:'b',reference:'dev'}
  const after={...selected,name:'b',worktreeId:'b1',state:'Preparando'}
  let writes=0,offline=false
  const manager=projectManager(target,async req=>{
    if(req.action==='workspace.addProjects'){
      writes++
      offline=true
      throw Error('SECRET')
    }
    assert.equal(req.action,'workspace.projects')
    if(offline)throw Object.assign(Error('SECRET'),{code:'serviceDisconnected'})
    return {projects:writes?[before,after]:[before]}
  })
  await manager.refresh()
  manager.change([selected])
  await manager.include([selected],[])
  assert.equal(manager.get().issue?.outcome,'unknown')
  assert.equal(manager.get().issue?.operation,'workspace.addProjects')
  assert.deepEqual(manager.get().selection,[selected])
  assert.deepEqual(manager.get().projects,[before])
  assert.doesNotMatch(JSON.stringify(manager.get().issue),/SECRET/)
  await manager.include([selected],[])
  offline=false
  await manager.refresh()
  assert.equal(writes,1)
  assert.deepEqual(manager.get().projects,[before,after])
  assert.deepEqual(manager.get().selection,[])
  assert.equal(manager.get().issue,undefined)
})

test('Gerenciar projetos · guarda a ordem original e não aplica um movimento sobre uma lista concorrente',async()=>{
  const rows=['a','b','c'].map(id=>({projectId:id,name:id,worktreeId:id,state:'Pronta',reference:'main'}))
  const next=[rows[2],rows[0],rows[1]]
  let writes=0
  const manager=projectManager({environmentId:'env',workspaceId:'w'},async req=>{
    if(req.action==='workspace.reorderProjects'){
      writes++
      assert.deepEqual(req.payload,{previousProjectIds:['a','b','c'],projectIds:['b','a','c']})
      throw Object.assign(Error('SECRET'),{code:'theActivityProjectsChangedRefreshTheList'})
    }
    return {projects:writes?next:rows}
  })
  await manager.refresh()
  await manager.move(0,1)
  assert.equal(manager.get().issue?.outcome,'changed')
  assert.deepEqual(manager.get().projects,next)
  manager.recover()
  assert.equal(manager.get().issue,undefined)
  assert.equal(writes,1)
  assert.throws(()=>checkedProjects([...rows,rows[0]]),ApplicationError)
})

test('Gerenciar projetos · consulta obsoleta não apaga lista e leitura recusada mantém a última versão',async()=>{
  let release!:()=>void
  const old=new Promise<void>(resolve=>{release=resolve})
  const item={projectId:'a',name:'A',worktreeId:'a1',reference:'main',state:'Pronta'}
  const manager=projectManager({environmentId:'env',workspaceId:'w'},async req=>{
    if(req.payload.revision===1){await old;return {projects:[]}}
    if(req.payload.revision===2)return {projects:[item]}
    return {projects:null}
  })
  const first=manager.refresh(1)
  await manager.refresh(2)
  release()
  await first
  assert.deepEqual(manager.get().projects,[item])
  await manager.refresh(3)
  assert.deepEqual(manager.get().projects,[item])
  assert.equal(manager.get().issue?.cause,'invalidResponse')
})

test('Nomes na lateral · usa o idioma da sessão e não confunde o nome padrão com confirmação manual',async()=>{
  const target={environmentId:'env',workspaceId:'w',sessionId:'s',conversationId:'c'}
  const previousTitle='Session 1'
  for(const title of [previousTitle,'review']){
    const result=await resolveRename(async req=>{
      if(req.action==='session.rename')throw Object.assign(Error('SECRET'),{code:'invalidName'})
      assert.equal(req.action,'session.name')
      assert.deepEqual(req.payload,{language:'en'})
      return {title}
    },command('session.rename',target,{previousTitle,title,language:'en'}))
    if(title===previousTitle)assert.ok('issue' in result&&result.issue.outcome==='unchanged')
    else assert.deepEqual(result,{saved:true})
  }
})

test('Nomes na lateral · não aceita nome de terminal de outra atividade',async()=>{
  const target={environmentId:'env',workspaceId:'w'}
  const request=command('terminal.rename',target,{id:'t',name:'new',previousName:'old'})
  const result=await resolveRename(async req=>{
    const terminal={id:'t',name:'new',target:{...target,workspaceId:'another'}}
    return req.action==='terminal.rename'?terminal:{terminals:[terminal]}
  },request)
  assert.ok('issue' in result)
  assert.equal(result.issue.cause,'invalidResponse')
  assert.equal(result.issue.outcome,'unknown')
})

test('Sugestão de título · exige recibo para confirmar dispensa e nunca repete ao verificar',async()=>{
  const target={environmentId:'env',workspaceId:'w',sessionId:'s',conversationId:'c'}
  const request=command('session.decideTitle',target,{offerId:'o',decision:'dismiss'})
  let writes=0
  const lost=await resolveTitleDecision(async req=>{
    if(req.action==='session.decideTitle')writes++
    throw Error('SECRET')
  },request,'pt-BR')
  assert.equal(lost?.outcome,'unknown')
  for(const offerId of ['o',null]){
    const result=await resolveTitleDecision(async req=>{
      assert.equal(req.action,'session.name')
      assert.deepEqual(req.payload,{language:'pt-BR',operationId:request.operationId,payload:request.payload})
      return {title:'local',offerId,decided:false}
    },request,'pt-BR',lost)
    assert.equal(result?.outcome,offerId?'unchanged':'changed')
    assert.doesNotMatch(JSON.stringify(result),/SECRET|local/)
  }
  const confirmed=await resolveTitleDecision(async req=>{
    assert.equal(req.action,'session.name')
    return {title:'local',offerId:null,decided:true}
  },request,'pt-BR',lost)
  assert.equal(confirmed,undefined)
  assert.equal(writes,1)
})

test('Encerramento · a verificação acompanha a sessão entre as listas sem repetir nem inverter a ação',async()=>{
  const target={environmentId:'A',workspaceId:'w',sessionId:'s',conversationId:'c'}
  const writes:Command[]=[]
  const checks:Command[]=[]
  let offline=true
  const controller=sessionLifecycle(async request=>{
    if(request.action!=='session.lifecycle'){
      writes.push(request)
      throw Object.assign(Error('SECRET'),{code:'serviceDisconnected'})
    }
    checks.push(request)
    if(offline)throw Error('SECRET')
    return {target,ended:true,applied:true,archived:false,blockers:[]}
  })
  const first=controller.run(target,'session.end')
  assert.equal(await controller.run(target,'session.end'),false)
  assert.equal(await first,false)
  assert.equal(controller.get().get(lifecycleKey(target))?.failure?.issue.outcome,'unknown')
  assert.equal(await controller.run(target,'session.resume'),false)
  assert.equal(await controller.run(target,'session.end',true),false)
  offline=false
  assert.equal(await controller.run(target,'session.end',true),true)
  assert.equal(writes.length,1)
  assert.equal(checks.length,3)
  for(const check of checks)assert.deepEqual(check.payload,{action:'session.end',operationId:writes[0].operationId})
  assert.equal(controller.get().size,0)
})

test('Retomada · outra conversa não confirma a retomada e a sessão encerrada de novo exige revisão',async()=>{
  const target={environmentId:'A',workspaceId:'w',sessionId:'s',conversationId:'c'}
  let mismatch=true
  const controller=sessionLifecycle(async request=>{
    if(request.action==='session.resume')throw Error('SECRET')
    return {target:mismatch?{...target,conversationId:'different'}:target,ended:true,applied:true,archived:false,blockers:[]}
  })
  const current=()=>controller.get().get(lifecycleKey(target))?.failure?.issue
  await controller.run(target,'session.resume')
  assert.equal(current()?.outcome,'unknown')
  controller.review(target)
  assert.equal(current()?.cause,'invalidResponse')
  mismatch=false
  await controller.run(target,'session.resume',true)
  assert.equal(current()?.outcome,'changed')
  controller.review(target)
  assert.equal(controller.get().size,0)
})

test('Encerramento · informa só impedimentos conhecidos e permite dispensar destino indisponível',async()=>{
  const target={environmentId:'A',workspaceId:'w',sessionId:'s',conversationId:'c'}
  const other={...target,sessionId:'other'}
  const controller=sessionLifecycle(async request=>{
    if(request.action==='session.end')throw Object.assign(Error('SECRET'),{code:'cannotEnd'})
    if(request.target.sessionId==='other')throw Object.assign(Error('SECRET'),{code:'sessionUnavailable'})
    return {target,ended:false,applied:false,archived:false,blockers:['queuedMessage','SECRET','activeTurnBlocker','queuedMessage']}
  })
  await Promise.all([controller.run(target,'session.end'),controller.run(other,'session.end')])
  const failure=controller.get().get(lifecycleKey(target))?.failure
  assert.deepEqual(failure?.blockers,['queuedMessage','activeTurnBlocker'])
  assert.doesNotMatch(JSON.stringify(failure),/SECRET/)
  assert.equal(controller.get().get(lifecycleKey(other))?.failure?.issue.outcome,'unavailable')
  controller.review(other)
  assert.equal(controller.get().size,1)
})

test('Arquivo · prazo inválido e prévia incompleta não autorizam arquivar',async()=>{
  const target={environmentId:'env',workspaceId:'w'}
  for(const value of ['0','-1','1.5','',String(Number.MAX_SAFE_INTEGER)])assert.equal(validRetention(value),false)
  assert.throws(()=>checkedPreview({token:'preview',issues:[{kind:'other',name:'SECRET'}]}),ApplicationError)
  let reads=0,writes=0
  const archive=archiveController(target,'0',async req=>{
    if(req.action!=='archive.preview'){writes++;return {}}
    if(!reads++)return {issues:[]}
    return {issues:[],token:'second'}
  })
  await archive.start('workspace.archive')
  assert.equal(archive.get().invalid,true)
  assert.equal(reads,0)
  archive.retention('21')
  await archive.start('workspace.archive')
  assert.equal(archive.get().issue?.cause,'invalidResponse')
  await archive.recover()
  assert.equal(archive.get().pending?.token,'second')
  assert.equal(writes,0)
  archive.cancel()
  assert.equal(archive.get().pending,undefined)
})

test('Arquivo · pasta indisponível exige suporte à preservação e confirmação mesmo sem pendências',async()=>{
  const target={environmentId:'env',workspaceId:'w'}
  let supported=false
  const writes:Command[]=[]
  const archive=archiveController(target,'',async req=>{
    if(req.action==='archive.preview'){
      assert.deepEqual(req.payload,{preserveFiles:true})
      return {issues:[],token:'review',preserveFiles:supported}
    }
    if(req.action==='archive.state')return {archived:true,generation:'a',stopping:false,processes:false,applied:true,superseded:false}
    writes.push(req)
    return {}
  })
  await archive.startPreserved()
  assert.equal(archive.get().issue?.cause,'invalidResponse')
  supported=true
  await archive.recover()
  assert.equal(archive.get().pending?.token,'review')
  assert.equal(writes.length,0)
  await archive.confirm()
  assert.deepEqual(writes.map(req=>[req.action,req.payload]),[['workspace.archive',{token:'review',preserveFiles:true}]])
  assert.equal(archive.get().generation,'a')
})

test('Arquivo · voltar à pasta bloqueada acompanha o pedido original até confirmar o recibo',async()=>{
  const target={environmentId:'env',workspaceId:'w'}
  const waiting=barrier()
  const writes:Command[]=[]
  let offline=true
  const send=async(req:Command)=>{
    if(req.action==='archive.preview')return {preserveFiles:true,issues:[],token:'preview'}
    if(req.action==='archive.state'){
      assert.equal(req.payload.operationId,writes[0].operationId)
      if(offline)throw Error('offline')
      return {archived:true,generation:'A',applied:true,stopping:false,processes:false,superseded:false}
    }
    writes.push(req)
    await waiting.promise
    throw Error('lost reply')
  }
  const archive=folderArchiveFor(target,send)
  await archive.startPreserved()
  const result=archive.confirm()
  const reopened=folderArchiveFor({...target},send)
  assert.equal(reopened.get().pending?.token,'preview')
  assert.equal(reopened.get().busy,true)
  assert.notEqual(folderArchiveFor({...target,environmentId:'other'},send),archive)
  assert.notEqual(folderArchiveFor({...target,workspaceId:'other'},send),archive)
  reopened.cancel()
  await reopened.startPreserved()
  await reopened.confirm()
  waiting.resolve()
  await result
  const unresolved=folderArchiveFor(target,send)
  assert.equal(unresolved.get().pending,undefined)
  assert.equal(unresolved.get().issue?.outcome,'unknown')
  offline=false
  await unresolved.recover()
  assert.equal(unresolved.get().generation,'A')
  assert.equal(writes.length,1)
  assert.notEqual(folderArchiveFor(target,send),archive)
})

test('Arquivo · após resposta perdida só consulta a operação e aguarda o encerramento dos processos',async()=>{
  const target={environmentId:'env',workspaceId:'w'}
  const writes:Command[]=[]
  let checks=0
  const archive=archiveController(target,'15',async req=>{
    if(req.action==='archive.preview')return {token:'SECRET',issues:[]}
    if(req.action==='archive.state'){
      assert.deepEqual(req.payload,{action:'memory.dismiss',operationId:writes[0].operationId,payload:writes[0].payload})
      if(checks++===0)throw Error('SECRET')
      return {archived:true,generation:'A',applied:true,stopping:false,processes:checks===2,superseded:false}
    }
    writes.push(req)
    throw Error('SECRET')
  })
  await archive.start('memory.dismiss')
  assert.equal(archive.get().issue?.outcome,'unknown')
  assert.doesNotMatch(JSON.stringify(archive.get().issue),/SECRET/)
  archive.enter(true)
  await archive.recover()
  assert.equal(archive.get().issue?.cause,'theActivityStillHasRunningProcesses')
  await archive.restore()
  await archive.recover()
  assert.equal(archive.get().generation,'A')
  assert.equal(archive.get().issue,undefined)
  assert.equal(writes.length,1)
})

test('Arquivo · restauração concluída seguida de outro arquivamento exige revisão da nova geração',async()=>{
  const target={environmentId:'env',workspaceId:'w'}
  const writes:Command[]=[]
  const archive=archiveController(target,'21',async req=>{
    if(req.action==='archive.preview')return {token:'first',issues:[]}
    if(req.action==='archive.state')return {archived:true,generation:writes.length===1?'A':'B',applied:true,
      stopping:false,processes:false,superseded:writes.length>1}
    writes.push(req)
    return {}
  })
  await archive.start('workspace.archive')
  await archive.restore()
  assert.deepEqual(writes[1].payload,{generation:'A'})
  assert.equal(archive.get().issue?.outcome,'changed')
  await archive.restore()
  await archive.recover()
  assert.equal(writes.length,2)
  assert.equal(archive.get().generation,'B')
})

test('Memória · dispensa concorrente mantém a edição local até a escolha explícita de descarte',async()=>{
  const target={environmentId:'env',workspaceId:'w'}
  const writes:Command[]=[]
  const controller=memoryController(target,async req=>{
    if(req.payload.revision===2)throw Error('SECRET')
    if(req.action==='memory.read')return writes.length?
      {state:'dismissed',memoryId:'next',draft:null,approved:null,loginRequired:false}:
      {state:'review',memoryId:'old',draft:'original',approved:null,loginRequired:false}
    writes.push(req)
    throw Object.assign(Error('SECRET'),{code:'revisionUnavailable'})
  })
  await controller.refresh()
  controller.edit('local SECRET')
  await controller.submit('memory.approve','archive')
  assert.deepEqual(writes[0].payload,{generation:'archive',expectedMemoryId:'old',expectedState:'review',text:'local SECRET'})
  assert.equal(controller.get().issue?.outcome,'changed')
  assert.equal(controller.get().memory?.state,'dismissed')
  await controller.refresh(2)
  assert.equal(controller.get().text,'local SECRET')
  await controller.refresh(3)
  assert.equal(controller.get().issue?.outcome,'changed')
  assert.equal(controller.get().text,'local SECRET')
  assert.doesNotMatch(JSON.stringify(controller.get().issue),/SECRET|original/)
  await controller.submit('memory.approve','archive')
  await controller.recover()
  assert.equal(controller.get().text,'')
  assert.equal(writes.length,1)
})

test('Memória · perda de resposta na aprovação exige verificar identidade e texto sem nova decisão',async()=>{
  const target={environmentId:'env',workspaceId:'w'}
  let offline=false
  const writes:Command[]=[]
  const controller=memoryController(target,async req=>{
    if(req.action==='memory.approve'){
      writes.push(req)
      offline=true
    }
    if(offline)throw Error('SECRET')
    if(writes.length)return {state:'approved',memoryId:writes[0].operationId,approved:'local',draft:null,loginRequired:false}
    return {state:'review',memoryId:'original',draft:'draft',approved:null,loginRequired:false}
  })
  await controller.refresh()
  controller.edit('local')
  await controller.submit('memory.approve','archive')
  await controller.recover()
  assert.equal(controller.get().issue?.outcome,'unknown')
  assert.equal(controller.get().text,'local')
  offline=false
  await controller.recover()
  assert.equal(controller.get().memory?.approved,'local')
  assert.equal(controller.get().issue,undefined)
  assert.equal(writes.length,1)
})

test('Memória · falha mantém rascunho anterior, ignora erro bruto e exige identificador na revisão',()=>{
  const state={state:'failed',memoryId:'m',draft:'anterior',approved:null,loginRequired:false,error:'SECRET',
    issue:{code:'memoryInterrupted',args:['SECRET']}}
  const result=checkedMemory(state)
  assert.equal(result.cause,'memoryInterrupted')
  assert.equal(result.draft,'anterior')
  assert.doesNotMatch(JSON.stringify(result),/SECRET/)
  assert.equal(checkedMemory({...state,state:'generating'}).draft,'anterior')
  assert.equal(checkedMemory({...state,loginRequired:true}).cause,'memoryLoginRequired')
  assert.throws(()=>checkedMemory({...state,state:'review',memoryId:null}),ApplicationError)
})

test('Memória · evento tardio não bloqueia edição nem apaga recusa ainda não revisada',async()=>{
  const controller=memoryController({environmentId:'env',workspaceId:'w'},async req=>{
    if(req.action==='memory.dismiss')throw Object.assign(Error('SECRET'),{code:'EACCES'})
    return {state:'review',memoryId:'id',draft:'original',approved:null,loginRequired:false}
  })
  await controller.refresh()
  const next=controller.refresh(2)
  assert.equal(controller.get().busy,false)
  controller.edit('preservar')
  await next
  await controller.submit('memory.dismiss','archive')
  await controller.refresh(3)
  assert.equal(controller.get().issue?.outcome,'unchanged')
  assert.equal(controller.get().text,'preservar')
})

test('Limpeza · prévia de outro projeto ou com itens repetidos não habilita remoção',()=>{
  const target={environmentId:'A',workspaceId:'w',projectId:'p',worktreeId:'t'}
  const item={id:'t',projectId:'p',name:'site',path:'/example',reason:null,lastAutomaticReason:null}
  assert.throws(()=>checkedCleanup({token:'x',items:[{...item,projectId:'other'}]},target),ApplicationError)
  assert.throws(()=>checkedCleanup({token:'x',items:[item,item]},target),ApplicationError)
  assert.throws(()=>checkedCleanup({items:[item]},target),ApplicationError)
  assert.deepEqual(checkedCleanup({token:'x',items:[item]},target).items,[item])
})

test('Limpeza · a seleção alterada exige outra conferência e mantém o trabalho local fora da confirmação',async()=>{
  const target={environmentId:'A',workspaceId:'w'}
  const item={id:'t',projectId:'p',name:'site',path:'/example',reason:null,lastAutomaticReason:null}
  const writes:Command[]=[]
  const controller=cleanupController(target,async req=>{
    if(req.action==='cleanup.preview')return {items:[{...item,reason:writes.length?'Trabalho local: SECRET':null}],token:'t'+writes.length}
    if(req.action==='cleanup.status')return {status:'missing'}
    writes.push(req)
    throw Object.assign(Error('SECRET'),{code:'theSelectionChangedReviewThePreview'})
  })
  await controller.preview()
  await controller.confirm()
  assert.equal(controller.get().issue?.outcome,'changed')
  await controller.confirm()
  await controller.recover()
  await controller.confirm()
  assert.equal(controller.get().preview?.token,'t1')
  assert.equal(writes.length,1)
})

test('Limpeza · consulta operação pendente sem reenvio e confere o resultado de cada pasta',async()=>{
  const writes:Command[]=[]
  let checks=0
  const controller=cleanupController({environmentId:'A',workspaceId:'w'},async req=>{
    if(req.action==='cleanup.preview')return {items:['a','b'].map(id=>({id,name:id,projectId:id,path:null,reason:null,lastAutomaticReason:null})),token:'SECRET'}
    if(req.action==='cleanup.status'){
      assert.deepEqual(req.payload,{action:'cleanup.confirm',operationId:writes[0].operationId,payload:writes[0].payload})
      checks++
      if(checks===1)return {status:'pending'}
      if(checks===2)return {status:'completed',items:[{id:'a',state:'done',reason:null}]}
      return {status:'completed',items:[{id:'a',state:'done',reason:null},{id:'b',state:'preserved',reason:'A prévia de limpeza mudou'}]}
    }
    writes.push(req)
    throw Error('SECRET')
  })
  await controller.preview()
  await controller.confirm()
  assert.equal(controller.get().issue?.outcome,'unknown')
  await controller.recover()
  assert.equal(controller.get().issue?.cause,'invalidResponse')
  await controller.confirm()
  await controller.recover()
  assert.equal(writes.length,1)
  assert.equal(controller.get().result?.removed,1)
  assert.equal(controller.get().result?.kept[0].id,'b')
  assert.doesNotMatch(JSON.stringify(controller.get().issue),/SECRET/)
})

test('Limpeza · prazo impedido por alteração concorrente preserva edição até nova confirmação explícita',async()=>{
  let current=5
  const writes:Command[]=[]
  const controller=cleanupPreferences('A',async req=>{
    if(req.action==='cleanup.policy')return {days:current}
    writes.push(req)
    current=writes.length===1?9:7
    throw Error('SECRET')
  })
  await controller.refresh()
  controller.edit({days:'0'})
  await controller.save()
  assert.equal(writes.length,0)
  controller.edit({days:'7'})
  await controller.save()
  assert.equal(controller.get().issue?.outcome,'changed')
  assert.equal(controller.get().days,'7')
  assert.equal(controller.get().current,9)
  await controller.recover()
  assert.equal(writes.length,1)
  await controller.save()
  assert.equal(controller.get().saved,true)
  assert.deepEqual(writes.map(req=>req.payload.previousDays),[5,9])
})

test('Exclusão · perda de resposta, consulta inválida e remoção parcial nunca reenviam a exclusão',async()=>{
  const target={environmentId:'A',workspaceId:'w'}
  const key=deletionKey(target)
  const calls:Command[]=[]
  const controller=deletionController(async request=>{
    calls.push(request)
    if(calls.length===1||calls.length===2)throw Error('SECRET')
    if(calls.length===3)return {status:'deleted',failed:'SECRET'}
    if(calls.length===4)return {status:'pending',step:'trees',failed:true}
    return {status:'deleted'}
  })
  await Promise.all([controller.remove(target,'SECRET','v1'),controller.remove(target,'SECRET','v1')])
  assert.equal(controller.get().get(key)?.issue?.outcome,'unknown')
  await controller.recover(key)
  assert.equal(controller.get().get(key)?.issue?.cause,'invalidResponse')
  await controller.recover(key)
  assert.equal(controller.get().get(key)?.issue?.cause,'deletionInProgress')
  assert.doesNotMatch(JSON.stringify(controller.get().get(key)?.issue),/SECRET/)
  await controller.remove(target,'SECRET','v2')
  await controller.recover(key)
  await controller.remove(target,'SECRET','v1')
  assert.equal(controller.get().get(key)?.deleted,true)
  assert.doesNotMatch(JSON.stringify(controller.get().get(key)),/SECRET/)
  assert.deepEqual(calls.map(req=>req.action),['workspace.delete',...Array(4).fill('workspace.deletionStatus')])
  for(const req of calls){
    assert.deepEqual(req.target,target)
    assert.deepEqual(req.payload,{generation:'v1'})
  }
})

test('Exclusão · mudança de geração e recusa exigem revisão por atividade e ambiente',async()=>{
  const target={environmentId:'A',workspaceId:'w'}
  const other={...target,environmentId:'B'}
  const calls:Command[]=[]
  const controller=deletionController(async request=>{
    calls.push(request)
    if(request.action==='workspace.delete')throw Object.assign(Error('SECRET'),{code:'theActivityFolderIdentityChanged'})
    return {status:request.target.environmentId==='A'?'unchanged':'changed'}
  })
  await controller.remove(target,'A','v1')
  await controller.remove(other,'B','v2')
  assert.equal(controller.get().get(deletionKey(target))?.issue?.cause,'theActivityFolderIdentityChanged')
  assert.equal(controller.get().get(deletionKey(other))?.issue?.outcome,'changed')
  await controller.recover(deletionKey(target))
  assert.equal(controller.get().size,1)
  await controller.recover(deletionKey(other))
  assert.equal(controller.get().size,0)
  assert.equal(calls.length,4)
})

test('Exclusão · pendência reaberta consulta o agendador sem iniciar exclusão',async()=>{
  const target={environmentId:'A',workspaceId:'w'}
  const calls:Command[]=[]
  const controller=deletionController(async request=>{
    calls.push(request)
    return {status:'unchanged',failed:true}
  })
  controller.track(target,'A','v1')
  await controller.remove(target,'A','v1')
  await controller.recover(deletionKey(target))
  assert.equal(controller.get().get(deletionKey(target))?.issue?.cause,'deletionScheduleFailed')
  assert.deepEqual(calls.map(req=>req.action),['workspace.deletionStatus'])
})

test('Raízes · recusa de um checkout preserva o vizinho e não expõe argumentos da causa',async()=>{
  const projects=[{projectId:'one',worktreeId:'a',name:'A',reference:'main',state:'Pronta',
    checkoutIssue:{code:'theWorktreeBranchChanged',args:['SECRET /private/']}},
    {projectId:'two',worktreeId:'b',name:'B',reference:'main',state:'Pronta'}]
  const calls:Command[]=[]
  const roots=rootController({environmentId:'A',workspaceId:'w'},async request=>{
    calls.push(request)
    if(calls.length===2)return {projects:[{...projects[0],checkoutIssue:{code:'SECRET'}}]}
    if(calls.length===3)throw Object.assign(Error('SECRET'),{code:'activityUnavailable'})
    return {projects}
  })
  await roots.read(1)
  const first=roots.get().projects!
  assert.deepEqual(calls[0].payload,{revision:1,inspectRoots:true})
  assert.deepEqual(first.filter(availableRoot).map(row=>row.projectId),['two'])
  const warning=checkoutFailure(first[0].checkoutIssue!)
  assert.equal(warning.cause,'theWorktreeBranchChanged')
  assert.doesNotMatch(JSON.stringify(warning),/SECRET/)
  await roots.read(2)
  assert.equal(roots.get().issue?.cause,'invalidResponse')
  await roots.read(3)
  assert.equal(roots.get().projects,first)
  assert.equal(roots.get().issue?.attempts.length,2)
  await roots.read(4)
  assert.equal(roots.get().issue,undefined)
})

test('Raízes · resposta atrasada de preparação não substitui a lista mais recente',async()=>{
  let reject!:(reason:Error)=>void
  const earlier=new Promise<Data>((_,fail)=>{reject=fail})
  const roots=rootController({environmentId:'A',workspaceId:'w'},async request=>request.payload.revision===1?earlier:{projects:[]})
  const read=roots.read(1)
  await roots.read(2)
  reject(Error('SECRET'))
  await read
  assert.deepEqual(roots.get(),{busy:false,projects:[]})
})

test('Raízes · ferramentas externas só repetem recusas conhecidas e ficam na pasta de origem',async()=>{
  const target={environmentId:'A',workspaceId:'w',projectId:'one',worktreeId:'a'}
  const calls:Command[]=[]
  async function send(req:Command){
    calls.push(req)
    if(calls.length===1)throw Object.assign(Error('SECRET'),{code:'vsCodeWasNotFoundInTheActivity'})
    if(calls.length===2)return {path:'/a'}
    throw Error('SECRET')
  }
  const denied=await openRootTool(send,target,'editor.open')
  assert.equal(denied?.outcome,'unchanged')
  assert.equal(await openRootTool(send,target,'editor.open',denied),undefined)
  const lost=await openRootTool(send,target,'files.reveal')
  assert.equal(lost?.outcome,'unknown')
  assert.equal(await openRootTool(send,target,'files.reveal',lost),undefined)
  assert.deepEqual(calls.map(call=>call.action),['editor.open','editor.open','files.reveal'])
  assert.deepEqual(calls[2].payload,{path:''})
  for(const req of calls)assert.deepEqual(req.target,target)
})

test('Raízes · montagem, reabertura e nova revisão consultam uma vez por transição',async()=>{
  const reads:unknown[]=[]
  const roots=rootController({environmentId:'A',workspaceId:'w'},async request=>{
    reads.push(request.payload.revision)
    return {projects:[]}
  })
  await roots.observe(1,true)
  await roots.observe(1,true)
  await roots.observe(1,false)
  await roots.observe(1,true)
  await roots.observe(1,false)
  await roots.observe(2,true)
  assert.deepEqual(reads,[1,1,2])
})

test('Árvore · uma pasta recusada não é vazia e uma atualização recusada preserva os itens',async()=>{
  let count=0
  const calls:Command[]=[]
  const reader=directoryReader({environmentId:'A',workspaceId:'w'},async request=>{
    count++
    calls.push(request)
    if(count===1||count===3)throw Object.assign(Error('SECRET /private'),{code:'EACCES'})
    return {path:'/root',entries:count===2?[{name:'item',directory:false}]:[]}
  })
  await reader.load('')
  assert.equal(reader.get().issues.get('')?.cause,'EACCES')
  assert.equal(reader.get().cache[''].entries,undefined)
  assert.doesNotMatch(JSON.stringify(reader.get().issues.get('')),/SECRET/)
  await reader.load('',true)
  await reader.load('')
  assert.equal(reader.get().issues.size,1)
  assert.equal(reader.get().cache[''].entries?.[0].name,'item')
  await reader.load('',true)
  assert.deepEqual(reader.get().cache[''].entries,[])
  assert.equal(reader.get().issues.size,0)
  for(const request of calls)assert.deepEqual(request.payload,{path:'',identities:true})
})

test('Árvore · remoção confirmada na pasta pai descarta resultados tardios de subpasta',async()=>{
  let count=0,release!:(value:Data)=>void
  const stale=new Promise<Data>(resolve=>{release=resolve})
  const reader=directoryReader({environmentId:'A',workspaceId:'w'},async request=>{
    if(request.payload.path==='child'){
      if(count++===0)throw Object.assign(Error('SECRET'),{code:'linkOutsideTheFileTree'})
      return stale
    }
    return {path:'/root',entries:count===0?[{name:'child',directory:true}]:[]}
  })
  await reader.load('')
  await reader.load('child')
  assert.equal(reader.get().issues.get('child')?.cause,'linkOutsideTheFileTree')
  const pending=reader.load('child',true)
  await reader.load('child',true)
  assert.equal(count,2)
  await reader.load('')
  release({path:'/root/child',entries:[{name:'SECRET',directory:false}]})
  await pending
  assert.equal(reader.get().cache.child,undefined)
  assert.equal(reader.get().issues.size,0)
  assert.equal(reader.get().busy.size,0)
})

test('Árvore · entradas inválidas e duplicadas não substituem uma leitura válida',()=>{
  for(const name of ['','..','a/b','\0']){
    assert.throws(()=>checkedDirectory({path:'/root',entries:[{name,directory:true}]}))
  }
  const entry={name:'readme',directory:false}
  assert.throws(()=>checkedDirectory({path:'/root',entries:[entry,entry]}))
  assert.throws(()=>checkedDirectory({path:'/root',entries:[{...entry,directory:1}]}))
})

test('Árvore · inspeção prévia à lixeira exige todos os rascunhos abertos do alvo',async()=>{
  const open=['outside','folder/one','folder/two']
  await assert.rejects(checkDrafts(['folder'],open,async path=>{
    if(path==='folder/two')throw Error('blocked')
    return {dirty:true}
  }))
  await assert.rejects(checkDrafts(['folder'],open,async()=>({dirty:null as unknown as boolean})))
  assert.deepEqual(await checkDrafts(['folder'],open,async path=>({dirty:path!=='folder/two'})),['one'])
})

test('Árvore · lista de rascunhos incompleta impede considerar a atividade conferida',async t=>{
  const f=await fixture(t)
  let invalid=true
  editorFor(t,f,'a.txt',async (_request,dispatch)=>invalid?{drafts:[{path:'a.txt',worktreeId:''},{}]}:dispatch())
  await assert.rejects(loadUnsaved(f.scope))
  assert.equal(draftsKnown(f.scope),false)
  invalid=false
  await loadUnsaved(f.scope)
  assert.equal(draftsKnown(f.scope),true)
})

test('Nomes · valida localmente e preserva edição após colisão sem reenviar até novo Enter',async()=>{
  const writes:Command[]=[]
  const names=nameController({environmentId:'A',workspaceId:'w'},async request=>{
    writes.push(request)
    if(writes.length===1)throw Object.assign(Error('SECRET'),{code:'EEXIST'})
    return {path:request.payload.path}
  },()=>false)
  names.begin({mode:'folder',parent:''})
  for(const value of ['..','/','worktrees']){
    names.edit(value)
    await names.submit()
    assert.equal(names.get()?.issue?.cause,value==='worktrees'?'reservedFileName':'invalidName')
  }
  assert.equal(writes.length,0)
  names.edit('taken')
  await names.submit()
  assert.equal(names.get()?.name,'taken')
  assert.equal(nameLocked(names.get()!),false)
  assert.equal(writes.length,1)
  names.edit('free')
  await names.submit()
  assert.equal(names.take()?.path,'free')
  assert.equal(names.take(),undefined)
  assert.deepEqual(writes.map(req=>req.payload),[{treeName:true,path:'taken'},{treeName:true,path:'free'}])
})

test('Nomes · bloqueia rascunho e verifica renomeação incerta pela solicitação original após mudança na árvore',async()=>{
  const target={environmentId:'A',workspaceId:'w',projectId:'p',worktreeId:'t'}
  const writes:Command[]=[],checks:Command[]=[]
  let dirty=true
  const names=nameController(target,async request=>{
    if(request.action==='files.nameStatus'){
      checks.push(request)
      if(checks.length===2)return {status:'pending'}
      if(checks.length===3)return {status:'confirmed'}
    }else writes.push(request)
    throw Object.assign(Error('SECRET'),{code:'serviceDisconnected'})
  },path=>dirty&&path==='src/one')
  names.begin({mode:'rename',path:'src/one'},'SECRET')
  names.edit('two')
  await names.submit()
  assert.equal(writes.length,0)
  assert.equal(names.get()?.issue?.cause,'treeDraftPending')
  dirty=false
  await Promise.all([names.submit(),names.submit()])
  names.edit('three')
  names.cancel()
  names.begin({mode:'file',parent:''})
  assert.equal(names.get()?.name,'two')
  assert.equal(nameLocked(names.get()!),true)
  assert.doesNotMatch(JSON.stringify(names.get()?.issue),/SECRET|src|two/)
  await names.submit()
  assert.equal(names.get()?.issue?.cause,'operationInProgress')
  await names.submit()
  assert.equal(names.take()?.path,'src/two')
  assert.equal(writes.length,1)
  assert.deepEqual(writes[0].payload,{treeName:true,path:'src/one',name:'two',expectedIdentity:'SECRET'})
  for(const check of checks){
    assert.deepEqual(check.target,target)
    assert.deepEqual(check.payload,{operationId:writes[0].operationId,action:'files.rename',payload:writes[0].payload})
  }
})

test('Nomes · resultado divergente ou sem recibo permite rever a pasta e não cria outra entrada',async()=>{
  for(const status of ['changed','unknown']){
    const calls:Command[]=[]
    const names=nameController({environmentId:'A',workspaceId:'w'},async request=>{
      calls.push(request)
      return request.action==='files.nameStatus'?{status}:{path:'/root/other'}
    },()=>false)
    names.begin({mode:'file',parent:''})
    names.edit('file')
    await names.submit()
    assert.equal(names.get()?.issue?.outcome,status)
    assert.equal(nameLocked(names.get()!),true)
    names.cancel()
    assert.equal(names.get(),undefined)
    assert.deepEqual(calls.map(request=>request.action),['files.create','files.nameStatus'])
  }
})

test('Transferência · consulta perdida mantém a operação original sem reenviar a movimentação',async()=>{
  const target={environmentId:'A',workspaceId:'w'}
  const calls:Command[]=[]
  const transfer=transferController(async req=>{
    calls.push(req)
    if(calls.length<3)throw Object.assign(Error('SECRET'),{code:'serviceDisconnected'})
    return {status:'confirmed',result:{paths:['folder/file'],identities:['new']}}
  })
  const waiting=new Promise<void>(resolve=>{
    const unsubscribe=transfer.subscribe(()=>{if(transfer.get().verify){unsubscribe();resolve()}})
  })
  let confirmed=0
  const job=transfer.run('files.move',async()=>{
    const result=await transfer.execute(target,'files.move',{paths:['file'],to:'folder'})
    assert.deepEqual(result.paths,['folder/file'])
    confirmed++
  })
  await waiting
  assert.equal(transfer.get().issue?.outcome,'unknown')
  await transfer.run('files.duplicate',async()=>{assert.fail('another operation')})
  transfer.recover()
  transfer.recover()
  await job
  assert.equal(confirmed,1)
  assert.equal(transfer.get().issue,undefined)
  assert.deepEqual(calls.map(req=>req.action),['files.move','files.transferStatus','files.transferStatus'])
  for(const check of calls.slice(1)){
    assert.deepEqual(check.target,target)
    assert.deepEqual(check.payload,{operationId:calls[0].operationId,action:'files.move',payload:calls[0].payload})
  }
})

test('Transferência · só as cópias concluídas entram no histórico e o aviso parcial omite caminhos',async()=>{
  const target={environmentId:'A',workspaceId:'w'}
  let writes=0
  const transfer=transferController(async()=>{
    writes++
    return {paths:['one'],identities:['identity'],issue:{code:'treeStorageFull',args:['SECRET']},error:'SECRET'}
  })
  let accepted:string[]=[]
  await transfer.run('files.copy',async()=>{
    const result=await transfer.execute(target,'files.copy',{sources:['/private/one','/private/two'],to:''})
    accepted=result.paths
  })
  assert.deepEqual(accepted,['one'])
  assert.equal(transfer.get().issue?.cause,'ENOSPC')
  assert.equal(transfer.get().total,2)
  assert.equal(transfer.get().done,1)
  assert.doesNotMatch(JSON.stringify(transfer.get()),/private|SECRET|identity/)
  transfer.recover()
  assert.equal(writes,1)
  assert.equal(transfer.get().issue,undefined)
})

test('Transferência · desfazer e refazer guardam versão atual e não repetem etapa já concluída',async()=>{
  const target={environmentId:'A',workspaceId:'w'}
  const calls:Command[]=[]
  const transfer=transferController(async req=>{
    calls.push(req)
    if(calls.length===2)throw Object.assign(Error('SECRET'),{code:'EACCES'})
    if(calls.length===1)return {paths:['one'],identities:['restored1']}
    if(calls.length===3)return {paths:['two'],identities:['restored2']}
    return {paths:['folder/one','folder/two'],identities:['next1','next2']}
  })
  const moved=['folder/one','folder/two']
  const tracked=transfer.tracked(target,moved,['original1','original2'])
  transfer.history.push(movedTreeItems(tracked,['one','two'],moved,'folder',()=>{}))
  await transfer.run('tree.undo',async()=>{await transfer.history.undo()})
  assert.equal(transfer.get().issue?.cause,'EACCES')
  assert.equal(transfer.get().done,1)
  assert.equal(transfer.get().total,2)
  assert.equal(transfer.get().issue?.outcome,'changed')
  transfer.recover()
  await transfer.run('tree.undo',async()=>{await transfer.history.undo()})
  await transfer.run('tree.redo',async()=>{await transfer.history.redo()})
  assert.deepEqual(calls.map(req=>req.payload.expectedIdentities),[['original1'],['original2'],['original2'],['restored1','restored2']])
  assert.equal(transfer.get().issue,undefined)
})

test('Lixeira · agrupa descendentes e invalida a confirmação quando surgem alterações locais',async()=>{
  assert.deepEqual(trashSelection(['folder/file','other','folder','other','folder/sub/note']),['other','folder'])
  let dirty=false
  const calls:Command[]=[]
  const bin=trashController({environmentId:'A',workspaceId:'w'},async request=>{
    calls.push(request)
    return {identities:['SECRET']}
  },()=>dirty)
  await bin.start(['folder','folder/file'])
  assert.deepEqual(bin.get()?.identities,['SECRET'])
  dirty=true
  await bin.confirm()
  assert.equal(bin.get()?.issue?.cause,'treeDraftPending')
  assert.equal(bin.get()?.identities,undefined)
  bin.close()
  assert.equal(bin.get(),undefined)
  assert.deepEqual(calls.map(req=>req.action),['files.trashPreview'])
})

test('Lixeira · só confirma a seleção revisada e retoma apenas o restante após uma recusa parcial',async()=>{
  const calls:Command[]=[]
  const bin=trashController({environmentId:'A',workspaceId:'w'},async request=>{
    calls.push(request)
    if(calls.length===1)throw Object.assign(Error('SECRET'),{code:'EACCES'})
    if(request.action==='files.trashPreview')return {identities:(request.payload.paths as string[]).map(path=>'id-'+path)}
    if(calls.length===3)return {trashed:['one'],error:true,issue:{code:'couldNotMoveToTrash',args:['SECRET']}}
    return {trashed:['two']}
  },()=>false)
  await bin.start(['one','two'])
  await bin.confirm()
  assert.equal(bin.get()?.issue?.operation,'files.trashPreview')
  await bin.recover()
  await Promise.all([bin.confirm(),bin.confirm()])
  assert.equal(bin.get()?.issue?.outcome,'changed')
  assert.doesNotMatch(JSON.stringify(bin.get()?.issue),/SECRET/)
  assert.deepEqual(bin.take(),{paths:['two'],removed:['one']})
  await bin.confirm()
  await bin.recover()
  assert.equal(calls.length,4)
  await bin.confirm()
  assert.deepEqual(calls[4].payload,{treeTrash:true,expectedIdentities:['id-two'],paths:['two']})
  assert.deepEqual(bin.take(),{paths:[],removed:['two']})
  assert.equal(bin.get(),undefined)
})

test('Lixeira · recibo inválido, Escape e perda de conexão não repetem a operação',async()=>{
  const calls:Command[]=[]
  const target={environmentId:'A',workspaceId:'w',worktreeId:'t',projectId:'p'}
  const bin=trashController(target,async request=>{
    calls.push(request)
    if(request.action==='files.trashPreview')return {identities:['old']}
    if(request.action==='files.trash')throw Error('SECRET')
    if(calls.length===3)throw Error('SECRET')
    if(calls.length===4)return {status:'confirmed',result:{trashed:['other']}}
    return {status:'confirmed',result:{trashed:['file']}}
  },()=>false)
  await bin.start(['file'])
  await bin.confirm()
  bin.close()
  assert.equal(bin.get()?.visible,false)
  await bin.recover()
  assert.equal(bin.get()?.issue?.outcome,'unknown')
  assert.equal(bin.take(),undefined)
  await bin.confirm()
  await bin.recover()
  assert.deepEqual(bin.take(),{paths:[],removed:['file']})
  assert.equal(calls.length,5)
  for(const read of calls.slice(2)){
    assert.deepEqual(read.target,target)
    assert.equal(read.action,'files.trashStatus')
    assert.deepEqual(read.payload,{action:'files.trash',operationId:calls[1].operationId,payload:calls[1].payload})
  }
})

test('Lixeira · seleção substituída exige selecionar de novo sem gravar',async()=>{
  let sent=0
  const bin=trashController({environmentId:'A',workspaceId:'w'},async request=>{
    if(request.action==='files.trashPreview')return {identities:['old']}
    sent++
    throw Object.assign(Error('SECRET'),{code:'treeItemChanged'})
  },()=>false)
  await bin.start(['file'])
  await bin.confirm()
  assert.equal(bin.get()?.issue?.outcome,'changed')
  await bin.recover()
  await bin.confirm()
  assert.equal(bin.get(),undefined)
  assert.equal(sent,1)
})

test('recursive search validates relative results, coverage flags and distinct files',()=>{
  for(const files of [[''],['..'],['a/../b'],['./a'],['a//b'],['/a'],['C:/a'],['a\\b'],['a','a'],[12],Array.from({length:5001},(_,n)=>String(n))])
    assert.throws(()=>checkedSearch({files,truncated:false}),error=>error instanceof ApplicationError&&error.issue.code==='invalidResponse')
  for(const flags of [{truncated:1},{partial:true,inaccessible:0},{inaccessible:1},{partial:true,inaccessible:1.5}])
    assert.throws(()=>checkedSearch({files:[],truncated:false,...flags}))
  assert.equal(checkedSearch({files:[],truncated:false}).cause,undefined)
  const partial=checkedSearch({files:['dir/item'],truncated:true,partial:true,inaccessible:2})
  assert.equal(partial.truncated,true)
  assert.equal(partial.inaccessible,2)
  assert.deepEqual(partial.files,['dir/item'])
})

test('recursive search keeps partial results on disconnection, clears after losing access and retries locally',async()=>{
  let attempt=0
  const reader=searchReader(env,async request=>{
    assert.equal(request.action,'files.list')
    assert.deepEqual(request.payload,{path:'',recursive:true})
    if(++attempt===1)return {files:['a'],truncated:false,partial:true,inaccessible:1}
    if(attempt===2)throw Object.assign(Error('SECRET'),{code:'serviceDisconnected'})
    if(attempt===3)throw Object.assign(Error('SECRET'),{code:'EACCES'})
    return {files:['b'],truncated:false}
  })
  await reader.read()
  await reader.read()
  assert.equal(reader.snapshot()?.stale,true)
  assert.deepEqual(reader.snapshot()?.files,['a'])
  await reader.read()
  assert.deepEqual(reader.snapshot(),{files:[],cause:'EACCES',truncated:false,busy:false})
  await reader.read()
  assert.deepEqual(reader.snapshot(),{files:['b'],truncated:false,busy:false})
})

test('closing recursive search retires late replies and duplicate retries are ignored',async()=>{
  let release!:(result:Data)=>void
  let count=0
  const reader=searchReader(env,async()=>++count===1?new Promise<Data>(resolve=>{release=resolve}):{files:['new'],truncated:false})
  const first=reader.read()
  await reader.read()
  assert.equal(count,1)
  reader.clear()
  await reader.read()
  release({files:['old'],truncated:false})
  await first
  assert.deepEqual(reader.snapshot()?.files,['new'])
})

test('terminal lists reject duplicates and foreign targets, preserving only previously confirmed rows on failure',async()=>{
  const target={...env,workspaceId:'here'}
  const row={target,id:'one',name:'shell',path:'/test'}
  for(const terminals of [[row,row],[{...row,target:env}],[{...row,target:{...target,environmentId:'other'}}],[{...row,name:''}],null])
    assert.throws(()=>checkedTerminals({terminals},target),error=>error instanceof ApplicationError&&error.issue.code==='invalidResponse')
  let reads=0
  const directory=terminalDirectory(target,async()=>{
    if(++reads===2)throw Object.assign(Error('SECRET'),{code:'EACCES'})
    return {terminals:reads===1?[row]:[]}
  })
  await directory.refresh()
  await directory.refresh()
  assert.equal(directory.snapshot().cause,'EACCES')
  assert.deepEqual(directory.snapshot().items,[row])
  await directory.stop(directory.snapshot().items[0],()=>assert.fail())
  assert.equal(reads,2)
  await directory.refresh()
  assert.deepEqual(directory.snapshot().items,[])
  assert.equal(directory.snapshot().cause,undefined)
})

test('terminal status verifies a lost close even after polling removes the row, without repeating the close',async()=>{
  const item={target:env,id:'live',name:'shell',path:'/test'}
  const calls:string[]=[]
  let ended=false,closed=0
  const directory=terminalDirectory(env,async request=>{
    calls.push(request.action)
    if(request.action==='terminal.list')return {terminals:ended?[]:[item]}
    if(request.action==='terminal.close'){
      ended=true
      throw Error('SECRET')
    }
    if(calls.length===3)throw Object.assign(Error('SECRET'),{code:'serviceDisconnected'})
    return {status:'ended'}
  })
  await directory.refresh()
  const row=directory.snapshot().items[0]
  const first=directory.stop(row,()=>closed++)
  await directory.stop(row,()=>assert.fail())
  await first
  await directory.refresh()
  assert.equal(directory.snapshot().items.length,0)
  assert.equal(directory.snapshot().pending.get(item.id)?.outcome,'unknown')
  assert.equal(closed,0)
  await directory.stop(row,()=>closed++)
  assert.equal(closed,1)
  assert.equal(directory.snapshot().pending.size,0)
  assert.deepEqual(calls,['terminal.list','terminal.close','terminal.status','terminal.list','terminal.status'])
})

test('terminal close checks a still running process and requires review before resubmission',async()=>{
  let sends=0
  const directory=terminalDirectory(env,async request=>{
    if(request.action==='terminal.list')return {terminals:[{target:env,id:'one',name:'shell',path:'/test'}]}
    if(request.action==='terminal.close'){sends++;throw Object.assign(Error('SECRET'),{code:'theTerminalIsStillRunning'})}
    return {status:'running'}
  })
  await directory.refresh()
  const row=directory.snapshot().items[0]
  await directory.refresh()
  await directory.stop(row,()=>assert.fail())
  assert.equal(directory.snapshot().pending.get(row.id)?.outcome,'unchanged')
  await directory.stop(row,()=>assert.fail())
  assert.equal(directory.snapshot().pending.size,0)
  assert.equal(sends,1)
})

test('closing terminal uses bounded status reads and requires confirmation of exit',async()=>{
  let reads=0
  const directory=terminalDirectory(env,async request=>{
    if(request.action==='terminal.list')return {terminals:[{target:env,id:'one',name:'shell',path:'/test'}]}
    if(request.action==='terminal.close')return {}
    return {status:++reads>3?'ended':'closing'}
  })
  await directory.refresh()
  const row=directory.snapshot().items[0]
  await directory.stop(row,()=>assert.fail())
  assert.equal(directory.snapshot().pending.get(row.id)?.outcome,'closing')
  assert.equal(reads,3)
  await directory.stop(row,()=>{})
  assert.equal(directory.snapshot().ended?.id,row.id)
})

test('terminal output validates the cursor before accepting a page and flags lost history',()=>{
  for(const page of [{output:'x',end:4},{output:1,end:5},{output:'',end:-1},{output:'',end:6.2},{output:'',end:4,review:1},{output:'',end:4,exitCode:'SECRET'}])
    assert.throws(()=>checkedPage(page,4),error=>error instanceof ApplicationError&&error.issue.code==='invalidResponse')
  assert.equal(checkedPage({output:'🟢',end:6},4).truncated,false)
  assert.equal(checkedPage({output:'part',end:50,exitCode:0},4).truncated,true)
})

test('terminal lost input receipt is checked by id and never sends input again',async()=>{
  for(const operation of ['terminal.write','terminal.submitReview'] as const){
    const lost=terminalFailure(operation,'serviceDisconnected','unknown','op')
    const requests:Command[]=[]
    const uncertain=await checkTerminal(async request=>{
      requests.push(request)
      throw Error('SECRET')
    },env,'one',lost)
    assert.equal(uncertain?.state,'unknown')
    assert.ok(uncertain)
    for(let i=0;i<10;i++){
      const pending=await checkTerminal(async request=>{
        requests.push(request)
        throw Error('receipt unavailable')
      },env,'one',uncertain)
      assert.equal(pending?.state,'unknown')
    }
    assert.equal(requests.length,11)
    const confirmed=await checkTerminal(async request=>{
      requests.push(request)
      return {status:'running',accepted:true,reviewPending:false}
    },env,'one',uncertain)
    assert.equal(confirmed,undefined)
    for(const request of requests){
      assert.equal(request.action,'terminal.status')
      assert.deepEqual(request.payload,{id:'one',operationId:'op'})
    }
    assert.doesNotMatch(JSON.stringify(uncertain),/SECRET/)
  }
})

test('terminal recovery distinguishes running, closing, ended and unavailable reviews',async()=>{
  const read=terminalFailure('terminal.read','invalidCursor')
  for(const status of ['running','closing','ended','bad']){
    const checked=await checkTerminal(async()=>({status}),env,'id',read)
    assert.equal(checked?.state,status==='bad'?'unknown':status)
  }
  const failed=terminalFailure('terminal.submitReview','revisionUnavailable','unknown','op')
  for(const reviewPending of [true,false]){
    const result=await checkTerminal(async()=>({status:'running',reviewPending}),env,'id',failed)
    assert.equal(result?.state,'review')
    assert.equal(result?.consumed,!reviewPending)
  }
})

test('opening a shell with a lost reply queries the receipt again and rejects a foreign destination',async()=>{
  const request=command('terminal.open',env)
  const actions:string[]=[]
  const result=await openShell(async cmd=>{
    actions.push(cmd.action)
    if(cmd.action==='terminal.open')throw Error('SECRET')
    return {status:'created',result:{id:'one',target:{environmentId:'other'}}}
  },request)
  assert.ok(typeof result!=='string')
  assert.equal(result.state,'unknown')
  const id=await openShell(async cmd=>{
    actions.push(cmd.action)
    assert.equal(cmd.payload.operationId,request.operationId)
    return {status:'created',result:{id:'one',target:env}}
  },request,result)
  assert.equal(id,'one')
  assert.deepEqual(actions,['terminal.open','tabs.created','tabs.created'])
})

test('document recovery keeps missing files distinct from binary previews, conflicts and denied reads',()=>{
  const binary=new ApplicationError({code:'binaryFile',args:[]})
  assert.equal(documentProblem({error:binary}),undefined)
  assert.equal(documentProblem({error:binary,dirty:true})?.state,'conflict')
  assert.equal(documentProblem({conflict:true,dirty:true})?.state,'conflict')
  assert.equal(documentProblem({dirty:true}),undefined)
  const missing={operation:'draft.read',cause:'ENOENT',state:'missing'}
  assert.deepEqual(documentProblem({missing:'SECRET /private-folder',dirty:true,conflict:true}),missing)
  assert.deepEqual(documentProblem({error:Object.assign(Error('SECRET'),{code:'ENOENT'})}),missing)
  assert.deepEqual(documentProblem({error:Object.assign(Error('ENOENT /SECRET'),{code:'EACCES'})}),
    {operation:'draft.read',cause:'EACCES',state:'failed'})
})

test('file write problems require verification and never assume a failed save was rejected',()=>{
  for(const operation of ['draft.put','draft.save'] as const){
    const error=Object.assign(Error('SECRET'),{code:'serviceDisconnected'})
    assert.deepEqual(documentProblem({error,operation,dirty:true}),{operation,cause:'serviceDisconnected',state:'unknown'})
    assert.equal(documentProblem({error:new ApplicationError({code:'theFileChangedOnDiskYourDraftWas',args:[]}),operation,dirty:true})?.state,'conflict')
  }
})

test('file manager launch distinguishes an uncertain reply from a confirmed refusal without leaking details',()=>{
  assert.deepEqual(revealProblem(Error('SECRET')),{operation:'files.reveal',cause:'unknown',state:'unknown'})
  assert.deepEqual(revealProblem(new ApplicationError({code:'couldNotOpenTheFileManager',args:['SECRET']})),
    {operation:'files.reveal',cause:'couldNotOpenTheFileManager',state:'failed'})
})

test('document retry confirms a lost draft.put by operation id before accepting later edits',async t=>{
  const f=await fixture(t),path='lost-draft.txt'
  writeFileSync(join(f.root,path),'initial')
  const calls:Command[]=[]
  let lost=false
  const editor=editorFor(t,f,path,async(request,send)=>{
    calls.push(request)
    const result=await send()
    if(request.action==='draft.put'&&!lost){
      lost=true
      throw Object.assign(Error('SECRET'),{code:'serviceDisconnected'})
    }
    return result
  })
  await editor.refresh()
  await editor.edit('local')
  await editor.retry()
  const puts=calls.filter(request=>request.action==='draft.put')
  assert.equal(puts.length,1)
  assert.ok(calls.some(request=>request.action==='draft.read'&&request.payload.verifyOperation===puts[0].operationId))
  assert.equal(editor.snapshot().error,undefined)
  assert.equal(pendingDraft(editor.file),undefined)
  assert.equal((await f.call('draft.read',f.scope,{path})).revision,1)
  await editor.edit('next')
  const result=await f.call('draft.read',f.scope,{path})
  assert.deepEqual([result.content,result.revision],['next',2])
  assert.equal(readFileSync(join(f.root,path),'utf8'),'initial')
})

test('document retry resumes a refused draft.put only when the draft is still current',async t=>{
  const f=await fixture(t),path='denied-draft.txt'
  writeFileSync(join(f.root,path),'initial')
  let writes=0
  const editor=editorFor(t,f,path,async(request,send)=>{
    if(request.action==='draft.put'&&++writes===1)throw Object.assign(Error('SECRET'),{code:'EACCES'})
    return send()
  })
  await editor.refresh()
  await editor.edit('local')
  assert.equal(editor.snapshot().operation,'draft.put')
  assert.equal(pendingDraft(editor.file)?.text,'local')
  await editor.retry()
  assert.equal(writes,2)
  assert.equal(pendingDraft(editor.file),undefined)
  assert.equal(editor.snapshot().error,undefined)
  const result=await f.call('draft.read',f.scope,{path})
  assert.deepEqual([result.content,result.revision],['local',1])
  assert.equal(readFileSync(join(f.root,path),'utf8'),'initial')
})

test('document retry preserves a newer draft from a second window and keeps local text',async t=>{
  const f=await fixture(t),path='changed-draft.txt'
  writeFileSync(join(f.root,path),'initial')
  const editor=editorFor(t,f,path,async(request,send)=>{
    if(request.action==='draft.put'&&request.payload.content==='local'&&request.payload.revision===0)
      throw Object.assign(Error('SECRET'),{code:'EACCES'})
    return send()
  })
  await editor.refresh()
  const before=editor.snapshot().draft!
  await editor.edit('local')
  await f.call('draft.put',f.scope,{path,content:'other window',base:before.base,revision:before.revision})
  await editor.retry()
  const result=await f.call('draft.read',f.scope,{path})
  assert.deepEqual([result.content,result.revision],['other window',1])
  assert.equal(editor.snapshot().draft?.content,'local')
  assert.equal(documentProblem(editor.snapshot())?.state,'conflict')
  assert.equal(readFileSync(join(f.root,path),'utf8'),'initial')
})

test('code editor watcher cannot silently dismiss a refused save and verification never writes',async t=>{
  const f=await fixture(t),path='watch-save.txt',disk=join(f.root,path)
  writeFileSync(disk,'initial')
  let saves=0
  const editor=editorFor(t,f,path,async(req,send)=>{
    if(req.action==='draft.save'&&++saves===1)throw new ApplicationError({code:'draftStorageDenied',args:[]})
    return send()
  })
  await editor.refresh()
  await editor.edit('unsaved')
  await editor.save()
  await editor.refresh()
  assert.equal(editor.snapshot().operation,'draft.save')
  assert.equal(editor.snapshot().draft?.content,'unsaved')
  assert.equal(editor.snapshot().draft?.dirty,true)
  await editor.retry()
  assert.equal(saves,1)
  assert.equal(editor.snapshot().error,undefined)
  assert.equal(editor.snapshot().draft?.dirty,true)
  assert.equal(readFileSync(disk,'utf8'),'initial')
  await editor.save()
  assert.equal(saves,2)
  assert.equal(readFileSync(disk,'utf8'),'unsaved')
  assert.equal(editor.snapshot().draft?.dirty,false)
})

test('code editor recovers an untitled draft without creating a file or repeating a confirmed write',async t=>{
  const f=await fixture(t)
  const tabs=await f.call('tabs.read',f.scope) as TabStrip
  const file:UntitledTab={kind:'untitled',target:f.scope,id:crypto.randomUUID(),number:23}
  const path=untitledDraftPath(file.id)
  await f.call('tabs.save',f.scope,{revision:tabs.revision,tabs:[...tabs.tabs,file],selected:tabKey(file)})
  const before=readdirSync(f.root)
  let writes=0,refuse=true
  installEditorTransport(t,f,async(req,send)=>{
    if(req.action==='draft.read'&&refuse)throw Object.assign(Error('SECRET'),{code:'EACCES'})
    if(req.action!=='draft.put')return send()
    if(++writes===1)throw Object.assign(Error('SECRET'),{code:'ENOSPC'})
    const result=await send()
    if(writes===3)throw Object.assign(Error('SECRET'),{code:'serviceDisconnected'})
    return result
  })
  const editor=new FileDraftEditor(file)
  await editor.refresh()
  assert.equal(editor.snapshot().operation,'draft.read')
  assert.equal(editor.snapshot().draft,undefined)
  refuse=false
  await editor.retry()
  await editor.edit('first')
  assert.equal(editor.snapshot().operation,'draft.put')
  assert.equal(editor.snapshot().draft?.content,'first')
  assert.equal(editor.snapshot().draft?.dirty,true)
  await editor.retry()
  assert.equal((await f.call('draft.read',f.scope,{path})).content,'first')
  await editor.edit('second')
  refuse=true
  await editor.retry()
  assert.equal(editor.snapshot().operation,'draft.put')
  assert.equal(editor.snapshot().draft?.content,'second')
  refuse=false
  await editor.retry()
  assert.equal(editor.snapshot().error,undefined)
  assert.equal(editor.snapshot().draft?.dirty,true)
  assert.equal((await f.call('draft.read',f.scope,{path})).content,'second')
  assert.equal(writes,3)
  assert.deepEqual(readdirSync(f.root),before)
})

test('typing after a lost draft receipt verifies the previous revision before writing the new text',async t=>{
  const f=await fixture(t),path='continued.txt'
  writeFileSync(join(f.root,path),'disk')
  const requests:Command[]=[]
  let offline=false
  const editor=editorFor(t,f,path,async(req,send)=>{
    requests.push(req)
    if(offline)throw Object.assign(Error('SECRET'),{code:'serviceDisconnected'})
    const response=await send()
    if(req.action==='draft.put'&&req.payload.content==='first'){
      offline=true
      throw Object.assign(Error('SECRET'),{code:'serviceDisconnected'})
    }
    return response
  })
  await editor.refresh()
  await editor.edit('first')
  const receipt=requests.at(-1)?.operationId
  await editor.edit('second')
  assert.equal(requests.at(-1)?.payload.verifyOperation,receipt)
  assert.equal(editor.snapshot().draft?.content,'second')
  assert.equal((await f.call('draft.read',f.scope,{path})).content,'first')
  offline=false
  await editor.retry()
  const writes=requests.filter(req=>req.action==='draft.put')
  assert.deepEqual(writes.map(req=>[req.payload.content,req.payload.revision]),[['first',0],['second',1]])
  assert.equal(editor.snapshot().error,undefined)
  assert.equal((await f.call('draft.read',f.scope,{path})).content,'second')
  assert.equal(readFileSync(join(f.root,path),'utf8'),'disk')
})

test('typing after a failed draft never adopts the revision of another window without a receipt',async t=>{
  const f=await fixture(t),path='two-editors.txt'
  writeFileSync(join(f.root,path),'disk')
  let writes=0
  const editor=editorFor(t,f,path,async(req,send)=>{
    if(req.action==='draft.put'&&++writes===1)throw Object.assign(Error('SECRET'),{code:'ENOSPC'})
    return send()
  })
  await editor.refresh()
  const {base,revision}=editor.snapshot().draft!
  await editor.edit('first')
  await f.call('draft.put',f.scope,{path,content:'another window',base,revision})
  await editor.edit('second')
  await editor.retry()
  assert.equal(writes,1)
  assert.equal(editor.snapshot().draft?.content,'second')
  assert.equal(documentProblem(editor.snapshot())?.state,'conflict')
  assert.equal((await f.call('draft.read',f.scope,{path})).content,'another window')
})

test('Markdown previews ignore stale image loads and release only their own blob',async()=>{
  const deferred=barrier(),shown=barrier()
  const revoked:string[]=[],displayed:string[]=[]
  const old=loadImagePreview(async()=>{
    await deferred.promise
    return {url:'old'}
  },async()=>assert.fail(),()=>assert.fail(),()=>assert.fail(),url=>revoked.push(url))
  old()
  const current=loadImagePreview(async()=>({url:'current'}),async()=>{},url=>{
    displayed.push(url)
    shown.resolve()
  },()=>assert.fail(),url=>revoked.push(url))
  await shown.promise
  deferred.resolve()
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(displayed,['current'])
  assert.deepEqual(revoked,['old'])
  current()
  current()
  assert.deepEqual(revoked,['old','current'])
})

test('Markdown image decoding errors and denied reads are classified without exposing the source',async()=>{
  for(const denied of [false,true]){
    const released:string[]=[]
    const cause=await new Promise<string>(resolve=>{
      loadImagePreview(async()=>{
        if(denied)throw Object.assign(Error('SECRET'),{code:'EACCES'})
        return {url:'bad'}
      },async()=>{throw Error('SECRET')},()=>assert.fail(),resolve,url=>released.push(url))
    })
    assert.equal(cause,denied?'EACCES':'invalidResponse')
    assert.deepEqual(released,denied?[]:['bad'])
  }
})

test('Markdown image unmount while decoding releases the blob exactly once and ignores a late error',async()=>{
  const decoding=barrier(),finish=barrier(),events:string[]=[]
  const close=loadImagePreview(async()=>({url:'first'}),async()=>{
    decoding.resolve()
    await finish.promise
    throw Error('SECRET')
  },()=>events.push('visible'),()=>events.push('failed'),url=>events.push('release '+url))
  await decoding.promise
  close()
  finish.resolve()
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(events,['release first'])
})

test('image preview distinguishes invalid transport data from an unreadable image',async()=>{
  for(const corrupted of [false,true]){
    const steps:string[]=[]
    const detected=await new Promise<{cause:string;decoding:boolean}>(resolve=>{
      loadImagePreview(async()=>{
        steps.push('read')
        if(!corrupted)throw new ApplicationError({code:'invalidResponse',args:[]})
        return {url:'blob:test'}
      },async()=>{
        steps.push('decode')
        throw Error('SECRET')
      },()=>assert.fail(),(cause,decoding)=>resolve({cause,decoding}),()=>steps.push('release'))
    })
    assert.deepEqual(detected,{cause:'invalidResponse',decoding:corrupted})
    assert.deepEqual(steps,corrupted?['read','decode','release']:['read'])
  }
})

test('an image replaced during a read cannot alter the latest preview or report an old failure',async()=>{
  const finish=barrier(),displayed=barrier(),events:string[]=[]
  const initial=loadImagePreview(async()=>{
    await finish.promise
    throw new ApplicationError({code:'treeItemChanged',args:[]})
  },async()=>assert.fail(),()=>assert.fail(),cause=>events.push(cause))
  initial()
  const next=loadImagePreview(async()=>({url:'blob:new'}),async()=>{},url=>{
    events.push(url)
    displayed.resolve()
  },cause=>events.push(cause),url=>events.push('released '+url))
  await displayed.promise
  finish.resolve()
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(events,['blob:new'])
  next()
  assert.deepEqual(events,['blob:new','released blob:new'])
})

import {checkedQuery,queryLimit,queryProblem,queryResponse,reviewQuery} from '../../ui/src/files/queryRecovery'

test('SQL recovery selects only a validated line in the current text and does not expose engine output',()=>{
  const sql='SELECT item,\nmissing FROM data'
  const syntax=(line:string)=>queryProblem(new ApplicationError({code:'querySyntax',args:[line,'SECRET']}),sql)
  assert.deepEqual(syntax('2'),{cause:'querySyntax',line:2})
  for(const bad of ['-1','0','1.5','1e0','3','SECRET'])assert.equal(syntax(bad).line,undefined)
  assert.deepEqual(queryProblem(Error('LINE 1: SECRET'),sql),{cause:'unknown',line:undefined})
  for(const code of ['querySyntax','queryTooLong','invalidQuery','emptyQuery','queryAccessDenied'])assert.ok(reviewQuery(code))
  for(const code of ['queryTimedOut','queryDataInvalid','queryParquetInvalid','invalidResponse','EACCES'])assert.ok(!reviewQuery(code))
})

test('SQL results distinguish empty rows, repeated column names, a truncated page and malformed IPC',async()=>{
  const column={name:'item',type:'VARCHAR'}
  const result={columns:[column,column],schema:[column],rows:[],more:false,elapsed:0}
  const empty=await queryResponse(async()=>result)
  assert.deepEqual(empty.rows,[])
  assert.notEqual(empty.columns[0].key,empty.columns[1].key)
  const rows=Array(queryLimit).fill([null,'item'])
  assert.equal(checkedQuery({...result,rows,more:true}).more,true)
  for(const patch of [{columns:[]},{schema:undefined},{columns:[{name:'item'}]},{rows:[[]]},{rows:[null]},
    {rows:[...rows,[]]},{more:true},{elapsed:NaN},{elapsed:-1}]){
    assert.throws(()=>checkedQuery({...result,...patch}),error=>error instanceof ApplicationError&&error.issue.code==='invalidResponse')
  }
})

test('Salvar como · resposta com destino incorreto exige confirmar arquivo sem novo envio',async t=>{
  const f=await tabFixture(t)
  const file:UntitledTab={kind:'untitled',target:f.scope,id:crypto.randomUUID(),number:1}
  const state=await f.call('tabs.read',f.scope) as TabStrip
  await f.call('tabs.save',f.scope,{revision:state.revision,tabs:[...state.tabs,file],selected:tabKey(file)})
  await writeDraft(file,'conteúdo',await loadEditor(file))
  let sends=0,denied=true
  f.service.send=async(req,send)=>{
    if(req.action==='draft.saveUntitled'){
      sends++
      await send()
      return {file:{kind:'file',target:f.scope,path:'outro.txt'}}
    }
    if(req.action==='files.read'&&denied)throw Error('SECRET')
    return send()
  }
  const check=await saveUntitledFile(file,f.scope,'novo.txt').catch(error=>error)
  assert.ok(check instanceof SaveConfirmation)
  assert.equal(check.operation,'files.read')
  assert.equal(check.diverged,false)
  denied=false
  assert.equal((await check.check())?.path,'novo.txt')
  assert.equal(sends,1)
  assert.equal(readFileSync(join(f.root,'novo.txt'),'utf8'),'conteúdo')
})

test('Salvar como · destino alterado após a troca de aba preserva o texto até decisão explícita',async t=>{
  const f=await tabFixture(t)
  const file:UntitledTab={kind:'untitled',target:f.scope,id:crypto.randomUUID(),number:1}
  const state=await f.call('tabs.read',f.scope) as TabStrip
  await f.call('tabs.save',f.scope,{revision:state.revision,tabs:[...state.tabs,file],selected:tabKey(file)})
  await writeDraft(file,'local',await loadEditor(file))
  const path=join(f.root,'novo.txt')
  let sends=0
  f.service.send=async(req,send)=>{
    if(req.action!=='draft.saveUntitled')return send()
    sends++
    await send()
    writeFileSync(path,'externo')
    throw Error('lost reply')
  }
  const check=await saveUntitledFile(file,f.scope,'novo.txt').catch(error=>error)
  assert.ok(check instanceof SaveConfirmation)
  assert.equal(check.diverged,true)
  assert.equal(check.content,'local')
  assert.equal(check.acceptDestination().path,'novo.txt')
  assert.equal(sends,1)
  assert.equal(readFileSync(path,'utf8'),'externo')
})

import {saveListing,saveAreas,fieldCause,saveProblem,returnToDraft} from '../../ui/src/files/saveAsRecovery'

test('Save as accepts only ready worktrees and verifies the folder snapshot before offering names',()=>{
  const root={target:{environmentId:'test',workspaceId:'a'},name:'Drafts'}
  const project={name:'UI',projectId:'front',worktreeId:'f',state:'Pronta',reference:'main'}
  const hidden={...project,projectId:'back',worktreeId:'b',state:'Preparando'}
  assert.deepEqual(saveAreas(root,[project,hidden]),[root,{name:'UI',target:{...root.target,projectId:'front',worktreeId:'f'}}])
  assert.throws(()=>saveAreas(root,[project,project]))
  const entry={name:'docs',directory:true}
  const folder={path:'/activity',entries:[entry],directoryIdentity:'v1'}
  assert.deepEqual(saveListing(folder,true),folder)
  for(const patch of [{directoryIdentity:''},{path:null},{entries:[entry,entry]},{entries:[{name:'../../x',directory:true}]},
    {entries:[{name:'worktrees',directory:true}]},{entries:[{name:'docs',directory:'false'}]}]){
    assert.throws(()=>saveListing({...folder,...patch},true),error=>error instanceof ApplicationError&&error.issue.code==='invalidResponse')
  }
})

test('Save as distinguishes corrections, a changed folder, partial creation and an uncertain tab replacement',()=>{
  assert.equal(fieldCause('EEXIST'),'anItemWithThatNameAlreadyExists')
  assert.equal(fieldCause('invalidTabSelection'),'invalidTabSelection')
  assert.equal(fieldCause('EACCES'),undefined)
  const issue=(code:string,check?:'tabs.read'|'files.read')=>saveProblem('draft.saveUntitled',Object.assign(Error('SECRET'),{code}),check)
  assert.equal(issue('treeItemChanged').outcome,'changed')
  assert.equal(returnToDraft('treeItemChanged'),false)
  assert.equal(returnToDraft(issue('draftDestinationCreated').cause),true)
  assert.equal(issue('EACCES').outcome,'unchanged')
  const unknown=issue('EACCES','files.read')
  assert.equal(unknown.outcome,'unknown')
  assert.deepEqual(unknown.attempts,[{operation:'draft.saveUntitled',result:'failed'},
    {operation:'tabs.read',result:'ok'},{operation:'files.read',result:'failed'}])
  assert.doesNotMatch(JSON.stringify(unknown),/SECRET/)
})

import {pendingClose} from '../../ui/src/files/closeDraft'

for(const action of ['discardDraft','saveDraft'] as const)test('Close must not mistake another window’s receipt for '+action,async t=>{
  const f=await tabFixture(t)
  const file={kind:'file' as const,target:f.scope,path:'a.txt'}
  await writeDraft(file,'local',await loadEditor(file))
  const prompt=await resolveClose(file,'checkDraft')
  let sent='',writes=0
  f.service.send=async(req,send)=>{
    if(req.action==='draft.put'||req.action==='draft.save'){
      writes++
      sent=req.operationId
      await f.call(req.action,req.target,req.payload)
      throw Error('offline')
    }
    if(sent)throw Error('offline')
    return send()
  }
  const uncertain=await resolveClose(file,action,prompt)
  assert.equal(uncertain.issue?.outcome,'unknown')
  assert.ok(sent)
  assert.equal(pendingClose(file)?.operationId,sent)
  assert.equal(await resolveClose(file,action,prompt),uncertain)
  f.service.send=async(req,send)=>{
    assert.equal(req.action,'draft.read')
    assert.equal(req.payload.verifyOperation,sent)
    return send()
  }
  const result=await resolveClose(file,'checkDraft')
  assert.equal(result.issue?.outcome,'changed')
  assert.ok(!result.done)
  assert.equal(writes,1)
  assert.equal(pendingClose(file),undefined)
})

test('Close protects a visible dirty buffer even when a different saved draft predates the dialog',async t=>{
  const f=await tabFixture(t)
  const file={kind:'file' as const,target:f.scope,path:'a.txt'}
  const editor=new FileDraftEditor(file)
  const detach=editor.subscribe(()=>{})
  t.after(detach)
  await editor.refresh()
  await editor.edit('visible')
  const draft=editor.snapshot().draft!
  await f.call('draft.put',file.target,{path:file.path,content:'remote',revision:draft.revision,base:draft.base})
  const prompt=await resolveClose(file,'checkDraft')
  assert.equal(prompt.issue?.outcome,'changed')
  assert.equal(editor.snapshot().draft?.content,'visible')
  assert.equal((await resolveClose(file,'discardDraft',prompt)).issue?.outcome,'changed')
  assert.equal((await loadEditor(file)).content,'remote')
})

test('Closing requires explicit overwrite of the disk version in the prompt',async t=>{
  const f=await tabFixture(t)
  const file={kind:'file' as const,target:f.scope,path:'a.txt'}
  const path=join(f.root,file.path)
  await writeDraft(file,'local',await loadEditor(file))
  writeFileSync(path,'external')
  const prompt=await resolveClose(file,'checkDraft')
  const first=prompt.draft!.diskBase
  assert.ok(!(await resolveClose(file,'saveDraft',prompt)).done)
  assert.equal(readFileSync(path,'utf8'),'external')
  writeFileSync(path,'changed again')
  const latest=await resolveClose(file,'saveDraft',prompt,first)
  assert.ok(!latest.done)
  assert.equal(readFileSync(path,'utf8'),'changed again')
  assert.ok((await resolveClose(file,'saveDraft',latest,latest.draft!.diskBase)).done)
  assert.equal(readFileSync(path,'utf8'),'local')
})

test('An external disk change after the close prompt asks for conflict review before discarding',async t=>{
  const f=await tabFixture(t)
  const file={kind:'file' as const,target:f.scope,path:'a.txt'}
  await writeDraft(file,'local',await loadEditor(file))
  const prompt=await resolveClose(file,'checkDraft')
  writeFileSync(join(f.root,file.path),'external')
  const result=await resolveClose(file,'discardDraft',prompt)
  assert.equal(result.issue?.cause,'theFileChangedOnDiskYourDraftWas')
  assert.ok(result.draft?.conflict)
  assert.equal((await loadEditor(file)).content,'local')
})

import {untitledTitle} from '../../ui/src/files/editorDrafts'

test('Closing an untitled buffer keeps its visible title when another window discarded the stored draft',async t=>{
  const f=await tabFixture(t)
  const file:UntitledTab={kind:'untitled',target:f.scope,id:crypto.randomUUID(),number:1}
  const state=await f.call('tabs.read',f.scope) as TabStrip
  await f.call('tabs.save',f.scope,{revision:state.revision,tabs:[...state.tabs,file],selected:tabKey(file)})
  const editor=new FileDraftEditor(file)
  t.after(editor.subscribe(()=>{}))
  await editor.refresh()
  await editor.edit('visible')
  const draft=editor.snapshot().draft!
  assert.equal(untitledTitle(file),'visible')
  await f.call('draft.put',file.target,{path:untitledDraftPath(file.id),discard:true,content:'',revision:draft.revision,base:draft.base})
  const prompt=await resolveClose(file,'checkDraft')
  assert.equal(prompt.issue?.outcome,'changed')
  assert.equal(untitledTitle(file),'visible')
  assert.equal(editor.snapshot().draft?.content,'visible')
})

import {copyPath,draftCopies,readComparison} from '../../ui/src/files/draftCopy'

test('Draft copy checks the original receipt and exact bytes after a lost reply without replaying a write',async()=>{
  const file={kind:'file' as const,target:env,path:'docs/note.txt'}
  const calls:Command[]=[]
  const gate=barrier()
  let checks=0
  const controller=draftCopies(file,async request=>{
    calls.push(request)
    if(request.action==='files.create'){
      await gate.promise
      throw Error('SECRET')
    }
    if(request.action==='files.nameStatus'){
      assert.equal(request.payload.operationId,calls[0].operationId)
      assert.deepEqual(request.payload.payload,calls[0].payload)
      if(++checks===1)return {status:'pending'}
      if(checks===2)throw Error('offline')
      return {status:'confirmed',result:{path:'/activity/docs/note-copy-1.txt',identities:['v1']}}
    }
    assert.equal(request.action,'files.read')
    assert.equal(request.payload.compareDraft,true)
    return {path:'/activity/docs/note-copy-1.txt',content:'SECRET'}
  })
  const save=controller.save('SECRET','copy')
  await controller.save('newer','copy')
  assert.equal(calls.length,1)
  gate.resolve()
  await save
  assert.equal(controller.get().issue?.cause,'operationInProgress')
  await controller.save('newer','copy')
  assert.equal(controller.get().issue?.outcome,'unknown')
  assert.doesNotMatch(JSON.stringify(controller.get().issue),/note|SECRET/)
  await controller.save('newer','copy')
  assert.deepEqual(controller.get().saved,{path:'docs/note-copy-1.txt',text:'SECRET'})
  await controller.save('SECRET','copy')
  assert.equal(calls.filter(request=>request.action==='files.create').length,1)
})

test('Draft copy skips explicit collisions and does not accept a replacement as a saved draft',async()=>{
  const file={kind:'file' as const,target:env,path:'data.v1/.config'}
  assert.equal(copyPath(file.path,'copy',2),'data.v1/.config-copy-2')
  const paths:string[]=[]
  const controller=draftCopies(file,async({action,payload})=>{
    const path='/root/'+payload.path
    if(action==='files.create'){
      paths.push(String(payload.path))
      if(paths.length===1)throw new ApplicationError({code:'anItemWithThatNameAlreadyExists',args:[]})
      return {path,identities:['v1']}
    }
    assert.equal(action,'files.read')
    return {path,content:paths.length===2?'other':'local'}
  })
  await controller.save('local','copy')
  assert.equal(controller.get().issue?.outcome,'changed')
  assert.equal(controller.get().saved,undefined)
  assert.equal(paths.length,2)
  await controller.save('local','copy')
  assert.equal(controller.get().saved?.path,'data.v1/.config-copy-3')
  assert.equal(new Set(paths).size,3)
})

test('Draft comparison rejects malformed results and copies stop on access refusal',async()=>{
  const file={kind:'file' as const,target:env,path:'data.txt'}
  for(const result of [{path:'/root/wrong',content:'private'},{path:'/root/data.txt',content:false}]){
    await assert.rejects(readComparison(file,async()=>result),error=>error instanceof ApplicationError&&error.issue.code==='invalidResponse')
  }
  const calls:string[]=[]
  const controller=draftCopies(file,async request=>{
    calls.push(request.action)
    throw Object.assign(Error('SECRET'),{code:'EACCES'})
  })
  await controller.save('private','copy')
  assert.equal(controller.get().issue?.outcome,'unchanged')
  assert.deepEqual(calls,['files.create'])
})

import {placeSnippet} from '../../ui/src/files/snippetRecovery'

test('Snippet insertion rejects foreign conversations, archived activities and late replies after cancellation',async()=>{
  const target={...env,workspaceId:'work',sessionId:'chat',conversationId:'current'}
  const ready={target,ended:false,archived:false}
  let inserted=0
  const insert=()=>{inserted++;throw Error('should not insert')}
  for(const patch of [{target:{...target,conversationId:'other'}},{archived:true},{ended:true},{target:null},{ended:1}]){
    const failure=await placeSnippet(target,'SECRET',async()=>({...ready,...patch}),()=>true,undefined,insert)
    assert.ok(failure?.issue)
    assert.equal(failure.issue.operation,'session.lifecycle')
    assert.doesNotMatch(JSON.stringify(failure.issue),/SECRET|current/)
  }
  const gate=barrier()
  let current=true
  const delayed=placeSnippet(target,'SECRET',async req=>{
    assert.deepEqual(req.payload,{snippet:true})
    await gate.promise
    return ready
  },()=>current,undefined,insert)
  current=false
  gate.resolve()
  assert.equal((await delayed)?.issue.outcome,'changed')
  assert.equal(inserted,0)
})

test('Snippet review remains read-only after a failed session check and a lost storage response',async()=>{
  const target={...env,workspaceId:'work',sessionId:'chat',conversationId:'current'}
  const available=async()=>({target,ended:false,archived:false})
  const offline=async()=>{throw Error('SECRET')}
  const attempt={key:'test',block:'SECRET',after:'draft SECRET'}
  const pending=await placeSnippet(target,'SECRET',available,()=>true,undefined,()=>({
    status:'unknown',cause:'EACCES',operation:'composer.draft.write',attempt,
  }))
  assert.equal(pending?.issue.outcome,'unknown')
  const denied=await placeSnippet(target,'SECRET',offline,()=>true,pending)
  assert.equal(denied?.attempt,attempt)
  const changed=await placeSnippet(target,'SECRET',available,()=>true,denied,(_target,_block,previous)=>{
    assert.equal(previous,attempt)
    return {status:'changed',operation:'composer.draft.write',cause:'treeItemChanged',attempt}
  })
  assert.ok(changed?.review)
  const failed=await placeSnippet(target,'SECRET',offline,()=>true,changed)
  assert.ok(failed?.review)
  assert.doesNotMatch(JSON.stringify(failed.issue),/SECRET|current/)
  assert.equal(await placeSnippet(target,'SECRET',available,()=>true,failed,()=>assert.fail('review must never reinsert')),undefined)
})

import {findState,matchNodes} from '../../ui/src/contentMatches'

test('In-content search keeps a zero count distinct from reading failure, a partial highlight and loading',()=>{
  assert.equal(findState('',false,0),'idle')
  assert.equal(findState('text',false,10),'loading')
  assert.equal(findState('text',true,0),'empty')
  assert.equal(findState('text',true,0,'content.find'),'failed')
  assert.equal(findState('text',true,2,'content.highlight'),'partial')
  assert.equal(findState('text',true,2),'ready')
})

test('In-content search uses literal strings and maps UTF-16 boundaries across inline formatting',()=>{
  assert.deepEqual([...matchNodes(['a','[V','2]','','[v2]'],'[v2]')],[
    {first:1,from:0,last:2,to:2},
    {first:4,from:0,last:4,to:4},
  ])
  assert.deepEqual([...matchNodes(['🌙a','b🌙','AB'],'ab')],[
    {first:0,from:2,last:1,to:1},
    {first:2,from:0,last:2,to:2},
  ])
  assert.deepEqual([...matchNodes(['ab','','cd'],'')],[])
  assert.deepEqual([...matchNodes(['a','.+*?^','b'],'.+*?^')],[{first:1,from:0,last:1,to:5}])
  assert.equal([...matchNodes(Array(12000).fill('x'),'X')].length,12000)
})

const pendingIndex={version:'v1',branch:'main',upstream:null,ahead:0,behind:0,changes:[{path:'a',letter:'M'}],staged:[],conflicts:[]}

test('Index rejects incomplete, malformed or duplicate rows and unexpected receipts',()=>{
  for(const input of [{version:''},{ahead:-1},{changes:[{path:'../a',letter:'M'}]},
    {changes:[...pendingIndex.changes,...pendingIndex.changes]},{result:'success'},{busy:1},{partial:'false'}])
    assert.throws(()=>checkedIndex({...pendingIndex,...input}))
  assert.throws(()=>checkedIndex(pendingIndex,true))
})

test('Index ignores a late poll and checks a lost receipt without repeating a write',async()=>{
  let release!:(value:Data)=>void
  const delayed=new Promise<Data>(resolve=>{release=resolve})
  const actions:Command[]=[]
  const index=indexController({environmentId:'env'},async request=>{
    actions.push(request)
    if(actions.length===1)return pendingIndex
    if(actions.length===2)return delayed
    if(actions.length===3)throw Error('SECRET')
    if(actions.length===4)return {...pendingIndex,result:'pending',busy:true}
    return {...pendingIndex,version:'v2',changes:[],staged:pendingIndex.changes,result:'confirmed'}
  })
  await index.refresh()
  const poll=index.refresh()
  await Promise.all([index.mutate('git.stage',['a'],'v1'),index.mutate('git.stage',['a'],'v1')])
  release(pendingIndex)
  await poll
  assert.equal(index.get().issue?.outcome,'unknown')
  assert.ok(!JSON.stringify(index.get()).includes('SECRET'))
  await index.recover()
  assert.equal(index.get().status?.version,'v2')
  assert.equal(index.get().issue,undefined)
  assert.deepEqual(actions.map(c=>c.action),['git.status','git.status','git.stage','git.status','git.status'])
  assert.equal(actions[4].payload.operationId,actions[2].operationId)
})

test('Index partial and stale states prevent writes until refreshed',async()=>{
  const actions:string[]=[]
  const index=indexController({environmentId:'env'},async request=>{
    actions.push(request.action)
    if(actions.length===2)throw Error()
    return {...pendingIndex,partial:actions.length===1}
  })
  await index.refresh()
  await index.mutate('git.discard',['a'],'v1')
  await index.recover()
  assert.ok(index.get().stale)
  await index.mutate('git.discard',['a'],'v1')
  await index.recover()
  assert.equal(index.get().issue,undefined)
  await index.mutate('git.discard',['a'],'v1',true)
  assert.equal(index.get().issue?.cause,'treeDraftPending')
  assert.deepEqual(actions,['git.status','git.status','git.status'])
})

test('Index retains an unconfirmed action without listeners until explicit review',async()=>{
  const actions:string[]=[]
  const index=indexController({environmentId:'env'},async request=>{
    actions.push(request.action)
    if(actions.length<=2)return pendingIndex
    if(actions.length===3)throw Error('offline')
    return {...pendingIndex,version:'new',result:'unknown'}
  })
  const unsubscribe=index.subscribe(()=>{})
  await index.refresh()
  await index.mutate('git.discard',['a'],'v1')
  unsubscribe()
  assert.equal(index.idle(),false)
  assert.equal(index.get().issue?.outcome,'unknown')
  index.review()
  assert.equal(index.get().stale,true)
  await index.refresh()
  await index.recover()
  assert.ok(index.get().review)
  assert.equal(index.get().issue?.outcome,'unknown')
  index.review()
  assert.equal(index.get().issue,undefined)
  assert.equal(index.get().status?.version,'new')
  assert.equal(index.idle(),true)
  assert.deepEqual(actions,['git.status','git.discard','git.status','git.status'])
})

test('Index keeps a local draft warning when an earlier poll finishes',async()=>{
  let release!:(value:Data)=>void
  const delayed=new Promise<Data>(resolve=>{release=resolve})
  let reads=0
  const index=indexController({environmentId:'env'},async request=>{
    assert.equal(request.action,'git.status')
    return ++reads===1?pendingIndex:delayed
  })
  await index.refresh()
  const poll=index.refresh()
  await index.mutate('git.discard',['a'],'v1',true)
  release({...pendingIndex,version:'new'})
  await poll
  assert.equal(index.get().issue?.cause,'treeDraftPending')
})

test('Commit checks a lost result with the original message and leaves the next edit alone',async()=>{
  const history:Command[]=[]
  const index=indexController({environmentId:'env'},async request=>{
    history.push(request)
    if(history.length===1)return pendingIndex
    if(history.length<=3)throw Error('offline')
    return {...pendingIndex,version:'next',changes:[],result:'confirmed'}
  })
  await index.refresh()
  index.edit('SECRET commit')
  const revision=index.revision()
  await Promise.all([index.commit(true,'v1',revision),index.commit(true,'v1',revision)])
  assert.equal(index.get().issue?.operation,'git.commit')
  assert.equal(index.get().issue?.outcome,'unknown')
  assert.ok(!JSON.stringify(index.get()).includes('SECRET'))
  assert.equal(index.message(),'SECRET commit')
  index.edit('next')
  await index.refresh()
  await index.recover()
  assert.equal(index.message(),'next')
  assert.equal(index.get().issue,undefined)
  assert.deepEqual(history.map(request=>request.action),['git.status','git.commit','git.status','git.status'])
  for(const {payload} of history.slice(2)){
    assert.equal(payload.operationId,history[1].operationId)
    assert.deepEqual(payload.payload,{message:'SECRET commit',expectedVersion:'v1',all:true})
  }
})

test('Commit confirmation applies to the exact edit, conflict-free checkout and index selection',async()=>{
  for(const [status,all,message,cause] of [
    [pendingIndex,true,'   ','enterACommitMessage'],
    [pendingIndex,false,'title','nothingToCommit'],
    [{...pendingIndex,staged:pendingIndex.changes},true,'title','treeItemChanged'],
    [{...pendingIndex,conflicts:[{path:'a',letter:'C'}]},true,'title','commitConflicts'],
    [pendingIndex,true,'edited','commitEdited'],
  ] as const){
    let calls=0
    const index=indexController({environmentId:'env'},async()=>{calls++;return status})
    await index.refresh()
    index.edit(message)
    const revision=index.revision()
    if(message==='edited')index.edit(message)
    await index.commit(all,'v1',revision)
    assert.equal(calls,1)
    assert.equal(index.get().issue?.cause,cause)
    assert.equal(index.message(),message)
    assert.equal(index.idle(),false)
  }
})

test('A failed all-files commit leaves the prepared state and requires a new staged-only submission',async()=>{
  const history:Command[]=[]
  const prepared={...pendingIndex,changes:[],staged:pendingIndex.changes,version:'prepared'}
  const index=indexController({environmentId:'env'},async request=>{
    history.push(request)
    if(history.length===1)return pendingIndex
    if(history.length===2)throw Object.assign(Error('SECRET'),{code:'gitCommit'})
    if(history.length===3)return {...prepared,result:'changed'}
    return {...pendingIndex,changes:[],version:'next',result:'confirmed'}
  })
  await index.refresh()
  index.edit('title')
  await index.commit(true,'v1')
  assert.equal(index.get().issue?.outcome,'changed')
  assert.equal(index.get().issue?.cause,'gitCommit')
  assert.deepEqual(index.get().status?.staged,prepared.staged)
  await index.commit(false,'prepared')
  await index.recover()
  assert.equal(history.length,3)
  assert.equal(index.message(),'title')
  await index.commit(false,'prepared')
  assert.equal(history[3].payload.all,false)
  assert.notEqual(history[3].operationId,history[1].operationId)
  assert.equal(index.message(),'')
  assert.equal(index.idle(),true)
})

test('Remote synchronization checks the branch, upstream, pending edits and version before sending',async()=>{
  const tracked={...pendingIndex,upstream:'origin/main'}
  for(const [status,action,dirty,version,cause] of [
    [tracked,'git.pull',true,'v1','treeDraftPending'],
    [tracked,'git.push',false,'obsolete','treeItemChanged'],
    [pendingIndex,'git.pull',false,'v1','gitRemoteTarget'],
    [{...tracked,branch:null},'git.push',false,'v1','detachedHeadNoBranchToPush'],
    [{...tracked,conflicts:[{path:'a',letter:'C'}]},'git.pull',false,'v1','remoteConflicts'],
  ] as const){
    const actions:string[]=[]
    const index=indexController({environmentId:'env'},async request=>{
      actions.push(request.action)
      return status
    })
    await index.refresh()
    await index.sync(action,version,dirty)
    assert.equal(index.get().issue?.cause,cause)
    await index.recover()
    assert.deepEqual(actions,['git.status'])
  }
})

test('Push without a receipt never infers publication from the local upstream or ahead count',async()=>{
  const history:Command[]=[]
  const index=indexController({environmentId:'env'},async request=>{
    history.push(request)
    if(history.length===1)return pendingIndex
    if(request.action==='git.push')throw Object.assign(Error('SECRET URL'),{code:'gitPush'})
    return {...pendingIndex,upstream:'origin/main',version:'new',result:'unknown'}
  })
  await index.refresh()
  index.edit('private message')
  await index.sync('git.push','v1')
  assert.equal(index.get().issue?.outcome,'unknown')
  assert.equal(index.get().issue?.cause,'gitPush')
  assert.equal(index.get().review,true)
  assert.ok(!JSON.stringify(index.get()).includes('SECRET'))
  await index.sync('git.push','new')
  await index.recover()
  assert.equal(history[3].payload.operationId,history[1].operationId)
  assert.deepEqual(history[3].payload.payload,{expectedVersion:'v1'})
  assert.equal(history[3].payload.action,'git.push')
  index.review()
  assert.equal(index.get().issue,undefined)
  assert.equal(index.message(),'private message')
  assert.deepEqual(history.map(request=>request.action),['git.status','git.push','git.status','git.status'])
})

test('Pull lost after fast-forward checks the original receipt, with no parallel push or replay',async()=>{
  const history:Command[]=[]
  const tracked={...pendingIndex,upstream:'origin/main',behind:1}
  const index=indexController({environmentId:'env'},async request=>{
    history.push(request)
    if(history.length===1)return tracked
    if(history.length<=3)throw Error('offline')
    return {...tracked,version:'updated',behind:0,result:'confirmed'}
  })
  await index.refresh()
  const pull=index.sync('git.pull','v1')
  assert.equal(index.get().remote,'git.pull')
  await index.sync('git.push','v1')
  await pull
  assert.equal(index.get().stale,true)
  assert.equal(index.get().remote,undefined)
  assert.equal(index.get().issue?.outcome,'unknown')
  await index.refresh()
  await index.recover()
  assert.equal(index.get().status?.behind,0)
  assert.equal(index.get().issue,undefined)
  assert.equal(history[3].payload.operationId,history[1].operationId)
  assert.deepEqual(history.map(request=>request.action),['git.status','git.pull','git.status','git.status'])
})

test('Diff mode retains a local selection on write failure and verifies before retrying',()=>{
  let value='split',writes=0,offline=true
  const preference=diffPreference(()=>({
    getItem(){if(offline)throw Error('SECRET');return value},
    setItem(_key,text){writes++;value=text;throw Error('SECRET')},
  }))
  assert.equal(preference.mode(),'unified')
  assert.equal(preference.issue()?.operation,'diff.mode.read')
  offline=false
  preference.recover()
  assert.equal(preference.mode(),'split')
  preference.select('unified')
  assert.equal(preference.mode(),'unified')
  assert.equal(preference.issue()?.operation,'diff.mode.save')
  assert.ok(!JSON.stringify(preference.issue()).includes('SECRET'))
  preference.recover()
  assert.equal(preference.issue(),undefined)
  assert.equal(writes,1)
})

test('Diff mode rejects invalid preferences and detects ignored writes',()=>{
  let value='unexpected',enabled=false
  const preference=diffPreference(()=>({getItem:()=>value,setItem(_key,text){if(enabled)value=text}}))
  assert.equal(preference.issue()?.operation,'diff.mode.read')
  preference.select('split')
  assert.equal(preference.issue()?.operation,'diff.mode.save')
  enabled=true
  preference.recover()
  assert.equal(value,'split')
  assert.equal(preference.issue(),undefined)
})

import {checkedDiff,diffReader} from '../../ui/src/diff/diffRecovery'

const comparisonData={path:'/checkout',file:'a',diff:'diff --git a/a b/a\n@@ -1 +1 @@\n-old\n+new\n',
  versions:{kind:'text',original:'old',modified:'new'}}

test('Comparison rejects malformed data and does not confuse missing versions with an empty or binary file',()=>{
  for(const replacement of [{diff:{}},{diff:'SECRET'},{path:''},{file:'b'},{previousPath:'../a'},
    {versions:{kind:'text',original:null,modified:null}},{versions:{kind:'text',original:4,modified:'a'}}])
    assert.throws(()=>checkedDiff({...comparisonData,...replacement},'a'))
  assert.equal(checkedDiff({...comparisonData,versions:{kind:'binary'}},'a').versions?.kind,'binary')
  assert.equal(checkedDiff({...comparisonData,diff:'',versions:{kind:'text',original:null,modified:null}},'a').patches.working,'')
  assert.equal(checkedDiff({...comparisonData,versions:{kind:'text',original:null,modified:''}},'a').versions?.kind,'text')
  assert.throws(()=>checkedDiff({path:'/repo',committed:'',staged:'',working:'',missing:['unexpected']}))
})

test('Comparison retains only its own staged patch after rejection, then refreshes complete text',async()=>{
  const calls:Command[]=[]
  const reader=diffReader(async request=>{
    calls.push(request)
    if(calls.length===1)return {...comparisonData,versions:{kind:'unavailable'}}
    if(calls.length===2)throw Object.assign(Error('SECRET'),{code:'gitDiffFailed'})
    return comparisonData
  },{environmentId:'test'},'a',true)
  await reader.read()
  assert.equal(reader.get().issue?.cause,'partial')
  await reader.read()
  assert.equal(reader.get().issue?.cause,'gitDiffFailed')
  assert.equal(reader.get().stale,true)
  assert.deepEqual(reader.get().value?.patches,{staged:comparisonData.diff})
  assert.ok(!JSON.stringify(reader.get().issue).includes('SECRET'))
  await reader.read()
  assert.equal(reader.get().issue,undefined)
  assert.equal(reader.get().value?.versions?.kind,'text')
  assert.ok(calls.every(r=>r.action==='worktree.diff'&&r.payload.inspectDiff===true&&r.payload.staged===true&&r.payload.file==='a'))
})

test('Comparison keeps partial project sections against a delayed empty response',async()=>{
  let release!:(value:Data)=>void
  const delayed=new Promise<Data>(resolve=>{release=resolve})
  const data={path:'/checkout',committed:'',staged:'',working:''}
  let count=0
  const reader=diffReader(async()=>{
    count++
    if(count===1)return delayed
    if(count===2)return {...data,working:comparisonData.diff,missing:['working','staged']}
    return data
  },{environmentId:'test'})
  const early=reader.read()
  await reader.read()
  release(data)
  await early
  assert.equal(reader.get().issue?.cause,'partial')
  assert.equal(reader.get().value?.patches.working,comparisonData.diff)
  assert.deepEqual(reader.get().value?.missing,['working','staged'])
  await reader.read()
  assert.equal(reader.get().issue,undefined)
  assert.equal(reader.get().value?.patches.working,'')
})

import {baseController,checkedPreview as checkedBasePreview} from '../../ui/src/explorer/baseRecovery'

const baseSample={label:'origin/main',branch:'feature',commit:'tip',head:'before',revision:'one',
  dirty:false,files:['a'],conflicts:null,commits:['abc New feature']}

test('Base preview distinguishes an unknown conflict prediction from invalid or duplicate entries',()=>{
  assert.equal(checkedBasePreview(baseSample).conflicts,null)
  for(const value of [{branch:''},{revision:undefined},{conflicts:['a','a']},{dirty:0},{files:[false]},{commits:'SECRET'}])
    assert.throws(()=>checkedBasePreview({...baseSample,...value}),ApplicationError)
})

test('Base update requires fresh confirmation after a changed checkout or a failed preview refresh',async()=>{
  const calls:Command[]=[]
  const base=baseController({environmentId:'test'},async request=>{
    calls.push(request)
    if(calls.length===1)return baseSample
    if(request.action==='base.start')throw Object.assign(Error('SECRET'),{code:'baseStale'})
    if(request.action==='base.pending')return {status:'changed',op:null}
    if(calls.length===4)throw Error('SECRET')
    return {...baseSample,revision:'two',dirty:true}
  })
  await base.preview()
  await base.submit()
  assert.equal(base.get().issue?.outcome,'changed')
  await base.recover()
  assert.equal(base.get().issue?.operation,'base.preview')
  assert.ok(!JSON.stringify(base.get().issue).includes('SECRET'))
  await base.submit()
  await base.recover()
  assert.equal(base.get().data?.revision,'two')
  assert.equal(base.get().data?.dirty,true)
  await base.submit(true)
  assert.equal(base.get().issue?.cause,'treeDraftPending')
  assert.deepEqual(calls.map(item=>item.action),['base.preview','base.start','base.pending','base.preview','base.preview'])
})

test('Closing the base dialog keeps a lost integration receipt and prevents any replay',async()=>{
  const calls:Command[]=[]
  const base=baseController({environmentId:'test'},async request=>{
    calls.push(request)
    if(calls.length===1)return baseSample
    if(calls.length<=3)throw Error('lost')
    if(calls.length===4)return {status:'running',op:null}
    return {status:'completed',op:null}
  })
  await base.preview()
  await Promise.all([base.submit(),base.submit()])
  assert.equal(base.get().issue?.outcome,'unknown')
  base.close()
  assert.equal(base.get().data,undefined)
  assert.equal(base.retained(),true)
  await base.preview()
  await base.recover()
  assert.equal(base.get().running,true)
  base.review()
  await base.recover()
  assert.equal(base.get().result,'completed')
  assert.deepEqual(calls.map(item=>item.action),['base.preview','base.start','base.pending','base.pending','base.pending'])
  for(const item of calls.slice(2))assert.equal(item.payload.operationId,calls[1].operationId)
})

test('Base update resumes an existing operation and never accepts a malformed response as completion',async()=>{
  let count=0
  const base=baseController({environmentId:'test'},async()=>{
    if(++count===1)return baseSample
    if(count===2)return {}
    if(count===3)return {status:'completed',op:{id:'missing'}}
    return {status:'pending',op:{id:'pending',stage:'merge',head:'old',branch:'feature',commit:'tip',label:'main'}}
  })
  await base.preview()
  await base.submit()
  assert.equal(base.get().issue?.outcome,'unknown')
  await base.recover()
  assert.equal(base.get().result,'pending')
})

import {conflictController,checkedConflict} from '../../ui/src/files/conflictRecovery'

const conflictOp={id:'merge-1',stage:'merge' as const,branch:'main',head:'old',commit:'tip',label:'origin/main'}
const conflictSample={op:conflictOp,version:'v1',files:['a'],
  data:{file:'a',revision:'old',ancestor:null,mine:'mine',incoming:'theirs',result:'initial',binary:false}}

test('Conflict editor refuses mismatched operations, malformed snapshots and false completion',()=>{
  for(const response of [{version:''},{files:[]},{files:['../a']},{files:['a','a']},{data:null},
    {op:{...conflictOp,id:'other'}},{op:{...conflictOp,stash:{}}},{op:{...conflictOp,collisions:[null]}},
    {data:{...conflictSample.data,revision:null}}])
    assert.throws(()=>checkedConflict({...conflictSample,...response},conflictOp),ApplicationError)
  assert.equal(checkedConflict({...conflictSample,data:null,files:[]},conflictOp).data,null)
})

test('Conflict review keeps a manual edit for copying, without applying it to a changed revision',async()=>{
  const history:Command[]=[]
  const controller=conflictController({environmentId:'test'},conflictOp,async request=>{
    history.push(request)
    if(history.length===1)return conflictSample
    if(request.action==='base.resolve')throw Object.assign(Error('SECRET'),{code:'baseStale'})
    if(request.action==='base.pending')return {op:conflictOp,status:'changed'}
    return {...conflictSample,version:'v2',data:{...conflictSample.data,revision:'new',result:'external'}}
  },()=>{})
  await controller.read()
  controller.edit('manual')
  await controller.submit('base.resolve','text')
  assert.equal(controller.get().issue?.outcome,'changed')
  assert.equal(controller.get().text,'manual')
  controller.dismiss()
  await controller.submit('base.abort')
  await controller.recover()
  assert.equal(controller.get().previous?.text,'manual')
  assert.equal(controller.get().text,'external')
  assert.deepEqual(history.map(r=>r.action),['base.read','base.resolve','base.pending','base.read'])
  assert.equal(history[1].payload.version,'v1')
  assert.equal(history[2].payload.operationId,history[1].operationId)
})

test('Conflict resolution with a lost reply verifies before rereading and requires explicit finish',async()=>{
  const history:Command[]=[]
  let notified=0
  const controller=conflictController({environmentId:'test'},conflictOp,async request=>{
    history.push(request)
    if(history.length===1)return conflictSample
    if(history.length<=3)throw Error('SECRET')
    if(history.length===4)return {status:'confirmed',op:conflictOp}
    if(request.action==='base.read')return {...conflictSample,data:null,version:'v2',files:[]}
    return {op:null}
  },()=>{notified++})
  await controller.read()
  controller.edit('result')
  await controller.submit('base.finish')
  await Promise.all([controller.submit('base.resolve','text'),controller.submit('base.resolve','text')])
  assert.equal(controller.get().issue?.outcome,'unknown')
  controller.dismiss()
  assert.equal(controller.idle(),false)
  await controller.recover()
  assert.equal(controller.get().view?.files.length,0)
  assert.equal(notified,0)
  await controller.submit('base.finish')
  assert.equal(notified,1)
  assert.equal(history[5].payload.version,'v2')
  assert.deepEqual(history.map(r=>r.action),['base.read','base.resolve','base.pending','base.pending','base.read','base.finish'])
})

test('Abort refusal and failed file refresh preserve the edit without replaying an abort',async()=>{
  const history:Command[]=[]
  const controller=conflictController({environmentId:'test'},conflictOp,async request=>{
    history.push(request)
    if(request.action==='base.pending')return {op:conflictOp,status:'unchanged'}
    if(request.action==='base.abort'||history.length===4)throw Object.assign(Error('SECRET'),{code:'EACCES'})
    return conflictSample
  },()=>{})
  await controller.read()
  controller.edit('manual')
  await controller.submit('base.abort')
  assert.equal(controller.get().issue?.outcome,'unchanged')
  controller.dismiss()
  await controller.read()
  assert.equal(controller.get().issue?.operation,'base.read')
  assert.equal(controller.get().text,'manual')
  await controller.recover()
  assert.equal(controller.get().text,'manual')
  assert.deepEqual(history.map(r=>r.action),['base.read','base.abort','base.pending','base.read','base.read'])
})

import {checkedRecovery} from '../../ui/src/files/conflictRecovery'
const recoverySample={...conflictOp,stage:'recovery' as const,stash:'a'.repeat(40),version:'restore',
  stashAvailable:true,collisions:['notes.md']}

test('Integration validates stash availability, version and collision paths before offering close',()=>{
  assert.equal(checkedRecovery(null),null)
  assert.equal(checkedRecovery({...recoverySample,stashAvailable:false})?.stashAvailable,false)
  for(const input of [{stash:'untrusted'},{version:''},{collisions:['../file']},{stashAvailable:undefined},{stashAvailable:'ok'}])
    assert.throws(()=>checkedRecovery({...recoverySample,...input}),ApplicationError)
})

test('Integration cannot preserve a missing stash, resume the recovery step or reuse an old decision',async()=>{
  const calls:Command[]=[]
  const controller=conflictController({environmentId:'test'},recoverySample,async request=>{
    calls.push(request)
    return {op:null}
  },()=>{})
  await controller.submit('base.preserve',undefined,false,{...recoverySample,stashAvailable:false})
  await controller.submit('base.resume')
  await controller.submit('base.preserve',undefined,false,{...recoverySample,id:'replaced'})
  await controller.submit('base.preserve',undefined,false,{...recoverySample,version:'replaced'})
  await controller.submit('base.preserve',undefined,false,{...recoverySample,version:undefined})
  assert.equal(calls.length,0)
})

test('Integration checks a lost preserve receipt without sending the stash or replaying an action',async()=>{
  const calls:Command[]=[]
  let notified=0
  const controller=conflictController({environmentId:'test'},recoverySample,async request=>{
    calls.push(request)
    if(calls.length<=2)throw Error('lost')
    return {status:'confirmed',op:null}
  },()=>{notified++})
  await controller.submit('base.preserve')
  assert.equal(controller.get().issue?.outcome,'unknown')
  controller.dismiss()
  await controller.submit('base.preserve')
  await controller.recover()
  assert.equal(notified,1)
  assert.deepEqual(calls.map(c=>c.action),['base.preserve','base.pending','base.pending'])
  assert.equal(calls[2].payload.operationId,calls[0].operationId)
  assert.equal(calls[0].payload.version,recoverySample.version)
  assert.ok(!JSON.stringify(calls).includes(recoverySample.stash))
})

test('Resume after a rejected operation checks a fresh version without automatic retry',async()=>{
  const calls:Command[]=[]
  const op={...recoverySample,stage:'restore' as const}
  let notifications=0
  const controller=conflictController({environmentId:'test'},op,async request=>{
    calls.push(request)
    if(request.action==='base.resume')throw Object.assign(Error('SECRET'),{code:'EACCES'})
    return {op,status:'unchanged'}
  },()=>{notifications++})
  await controller.submit('base.resume')
  assert.equal(controller.get().issue?.outcome,'unchanged')
  assert.equal(controller.get().issue?.cause,'EACCES')
  await controller.recover()
  assert.equal(notifications,1)
  assert.equal(calls[0].payload.version,op.version)
  assert.deepEqual(calls.map(r=>r.action),['base.resume','base.pending'])
})

import {adviceController,checkedAdvice} from '../../ui/src/chat/adviceRecovery'

const guideBlock=(index:number)=>'<<<<<<< HEAD\nlocal '+index+'\n=======\nremote\n>>>>>>> topic\n'
const guideSuggestion=(index:number)=>({index,mine:'local side',incoming:'remote side',reason:'combine',result:'merged '+index+'\n'})
const guideReply={message:'review both',proposals:[guideSuggestion(0)]}

test('Guidance rejects invalid indices, duplicate proposals, markers and malformed explanations',()=>{
  for(const proposals of [[guideSuggestion(1)],[guideSuggestion(0),guideSuggestion(0)],
    [{...guideSuggestion(0),reason:' '}],[{...guideSuggestion(0),result:'<<<<<<< HEAD'}]])
    assert.throws(()=>checkedAdvice({...guideReply,proposals},guideBlock(0)),ApplicationError)
  assert.equal(checkedAdvice({...guideReply,proposals:[{...guideSuggestion(0),result:''}]},guideBlock(0)).proposals[0].result,'')
})

test('Guidance retains the question after lost delivery, never resends on review and drops a late reply',async()=>{
  let source=guideBlock(0)
  let release!:(value:Data)=>void
  const delayed=new Promise<Data>(resolve=>{release=resolve})
  const calls:Command[]=[]
  const guide=adviceController({environmentId:'test'},conflictOp,conflictSample.data,'claude',async request=>{
    calls.push(request)
    if(calls.length===1)throw Object.assign(Error('SECRET'),{code:'serviceDisconnected'})
    return delayed
  },()=>source,()=>assert.fail('no automatic edit'))
  guide.ask('private question')
  await guide.analyze('en')
  assert.equal(guide.get().issue?.outcome,'unknown')
  assert.doesNotMatch(JSON.stringify(guide.get().issue),/SECRET|private question/)
  guide.dismiss()
  assert.equal(guide.get().question,'private question')
  assert.equal(calls.length,1)
  const next=guide.analyze('en')
  await guide.analyze('en')
  source='manual'
  release(guideReply)
  await next
  assert.equal(guide.get().issue?.outcome,'changed')
  assert.equal(guide.get().question,'private question')
  assert.equal(guide.get().history.length,0)
  assert.equal(calls.length,2)
})

test('Guidance preserves suggestions through a failed revision check and applies only valid approved blocks',async()=>{
  let source=guideBlock(0)+guideBlock(1)
  const calls:Command[]=[]
  const guide=adviceController({environmentId:'test'},conflictOp,conflictSample.data,'codex',async request=>{
    calls.push(request)
    if(calls.length===1)return {...guideReply,proposals:[guideSuggestion(0),guideSuggestion(1)]}
    if(calls.length===2)throw Object.assign(Error('SECRET'),{code:'EACCES'})
    return conflictSample
  },()=>source,value=>{source=value})
  await guide.analyze('pt-BR')
  await guide.apply(1)
  assert.equal(guide.get().proposals.length,2)
  assert.equal(guide.get().issue?.operation,'base.read')
  guide.dismiss()
  source=source.replace('local 0','mine')
  await guide.apply()
  assert.equal(guide.get().stale,1)
  assert.equal(guide.get().issue?.operation,'base.apply')
  assert.equal(source,guideBlock(0).replace('local 0','mine')+'merged 1\n')
  assert.deepEqual(calls.map(r=>r.action),['base.guide','base.read','base.read'])
})

test('Guidance does not apply proposals after leaving a file or a change on disk',async()=>{
  let source=guideBlock(0)
  const guide=adviceController({environmentId:'test'},conflictOp,conflictSample.data,'codex',async request=>
    request.action==='base.guide'?guideReply:conflictSample,()=>source,value=>{source=value})
  const unsubscribe=guide.subscribe(()=>{})
  await guide.analyze('en')
  const pending=guide.apply(0)
  unsubscribe()
  await pending
  assert.equal(source,guideBlock(0))
  assert.equal(guide.get().issue?.outcome,'changed')
  const changed=adviceController({environmentId:'test'},conflictOp,conflictSample.data,'codex',async request=>
    request.action==='base.guide'?guideReply:{...conflictSample,data:{...conflictSample.data,revision:'new'}},()=>source,value=>{source=value})
  await changed.analyze('en')
  await changed.apply()
  assert.equal(changed.get().issue?.cause,'baseStale')
  assert.equal(source,guideBlock(0))
})

const githubResult={
  repository:'team/app',originVersion:'origin',branch:'feature',
  pr:{number:7,title:'Changes',draft:false,state:'OPEN',url:'https://github.com/team/app/pull/7'},
  checks:[{name:'Build',status:'COMPLETED',conclusion:'FAILURE',url:null}],
  comments:[{kind:'comment',author:'Ana',bot:false,body:'ok',url:null}],
}

test('Checks separate completed failures, unavailable results and partial discussions',()=>{
  const partial=checkedPull({...githubResult,missing:['reviews'],issue:{code:'githubRateLimit',args:[]}})
  assert.equal(partial.issue?.cause,'githubRateLimit')
  assert.deepEqual(currentChecks(partial),githubResult.checks)
  assert.deepEqual(currentChecks({...partial,stale:true}),[])
  const missing=checkedPull({...githubResult,checks:[],missing:['checks']})
  assert.deepEqual(currentChecks(missing),[])
  assert.equal(missing.comments?.length,1)
  assert.equal(checkedPull({...githubResult,checks:[],comments:[],branch:null,pr:null}).branch,null)
})

test('Checks reject foreign origins, unsafe links and inconsistent replies',()=>{
  assert.throws(()=>checkedPull(githubResult,'other'))
  for(const bad of [{pr:null},{repository:'team/different'},{missing:['comments']},{branch:null},
    {checks:[{...githubResult.checks[0],url:'file:///secret'}]},
    {comments:[{...githubResult.comments[0],url:'https://name:secret@example.org/'}]},
    {missing:['reviews'],issue:{code:'projectPullsDenied'}}])
    assert.throws(()=>checkedPull({...githubResult,...bad}))
})

test('Checks coalesce refreshes, mark temporary failures and remove private data when access is denied',async()=>{
  let calls=0
  const reader=pullReader({environmentId:'env'},async request=>{
    calls++
    assert.equal(request.payload.inspectChecks,true)
    if(calls===2)throw Object.assign(Error('SECRET'),{code:'serviceDisconnected'})
    if(calls===3)throw Object.assign(Error('SECRET'),{code:'projectPullsDenied'})
    return githubResult
  },'origin')
  await Promise.all([reader.read(),reader.read()])
  assert.equal(calls,1)
  await reader.read()
  assert.equal(reader.get().stale,true)
  assert.ok(reader.get().pr)
  await reader.read()
  assert.equal(reader.get().pr,undefined)
  assert.equal(reader.get().comments,undefined)
  assert.doesNotMatch(JSON.stringify(reader.get()),/SECRET/)
  await reader.read()
  assert.equal(reader.get().issue,undefined)
  assert.equal(currentChecks(reader.get()).length,1)
})

import {historyController} from '../../ui/src/chat/historyRecovery'

test('History verification never sends consent again after an uncertain response',async()=>{
  const calls:string[]=[]
  const controller=historyController({environmentId:'env'},async request=>{
    calls.push(request.action)
    if(calls.length===1)throw Object.assign(Error('SECRET'),{code:'serviceDisconnected'})
    if(calls.length===2)return {}
    return {previous:true,allowed:true}
  })
  await Promise.all([controller.allow(),controller.allow()])
  assert.equal(controller.get().issue?.outcome,'unknown')
  assert.doesNotMatch(JSON.stringify(controller.get()),/SECRET/)
  controller.review()
  await controller.allow()
  await Promise.all([controller.verify(),controller.verify()])
  assert.deepEqual(calls,['chat.allowHistory','chat.historyStatus','chat.historyStatus'])
  assert.deepEqual(controller.get(),{allowed:true})
})

test('History denial requires explicit review and unavailable history can be dismissed',async()=>{
  for(const previous of [false,true]){
    const controller=historyController({environmentId:'env'},async request=>{
      if(request.action==='chat.allowHistory')throw Object.assign(Error(),{code:'EACCES'})
      return {previous,allowed:false}
    })
    await controller.allow()
    assert.equal(controller.get().issue?.outcome,previous?'unchanged':'unavailable')
    controller.review()
    assert.deepEqual(controller.get(),previous?{}:{dismissed:true})
  }
})

import {connectionController,connectionHint} from '../../ui/src/chat/connectionRecovery'

test('Agent reconnection verifies the same attempt until the connection is confirmed',async()=>{
  const requests:Command[]=[]
  const controller=connectionController({environmentId:'env',sessionId:'one',conversationId:'chat'},'codex',async request=>{
    requests.push(request)
    if(request.action==='chat.reconnect')throw Object.assign(Error('SECRET'),{code:'serviceDisconnected'})
    if(requests.length===2)return {status:'malformed'}
    return {status:requests.length===3?'pending':'connected'}
  },'codexHistoryUnavailable')
  await Promise.all([controller.recover(),controller.recover()])
  assert.equal(controller.get().report.outcome,'unknown')
  await controller.recover()
  assert.equal(controller.get().pending,true)
  await controller.recover()
  assert.equal(controller.get().confirmed,true)
  assert.deepEqual(requests.map(r=>r.action),['chat.reconnect','chat.connectionStatus','chat.connectionStatus','chat.connectionStatus'])
  for(const request of requests.slice(1)){
    assert.equal(request.payload.operationId,requests[0].operationId)
    assert.equal(request.payload.provider,'codex')
    assert.deepEqual(request.target,requests[0].target)
  }
  assert.doesNotMatch(JSON.stringify(controller.get()),/SECRET/)
})

test('An intervention can change the cause during reconnection without erasing attempts',async()=>{
  let release!:(result:Data)=>void
  const reading=new Promise<Data>(resolve=>{release=resolve})
  const controller=connectionController({environmentId:'env'},'codex',async request=>{
    if(request.action==='chat.reconnect')return reading
    return {status:'disconnected'}
  },'codexHistoryUnavailable',1)
  assert.equal(connectionHint(controller.get().report.cause),'connectionHistory')
  const attempt=controller.recover()
  controller.intervene('codexRequiresSignInRunCodexLoginIn',2)
  release({connected:true})
  await attempt
  controller.intervene('codexHistoryUnavailable',1)
  assert.equal(connectionHint(controller.get().report.cause),'connectionAuth')
  assert.equal(controller.get().report.outcome,'unchanged')
  assert.equal(controller.get().report.attempts.length,2)
  controller.intervene('SECRET',3)
  assert.equal(controller.get().report.cause,'unknown')
  assert.equal(controller.get().report.attempts.length,2)
})

import {projectTimeline} from '../../ui/src/chat/timeline'
import {turnResult,turnGuidance,timelineReport} from '../../ui/src/chat/timelineRecovery'

test('A completed turn has no warning, interruption and failure have one even if the last event repeats',()=>{
  const context={target:{environmentId:'env',turnId:'turn'},operationId:'operation'}
  const start={...context,sequence:1,kind:'turn.started',payload:{at:10}}
  for(const status of ['completed','interrupted','failed']){
    const end={...context,sequence:2,kind:'turn.completed',payload:{status,text:'SECRET',issue:{code:'agentDisconnected',args:['SECRET']}}}
    const rows=projectTimeline([start,end,end],{toolCalls:'collapsed',expanded:new Set()})
    if(status==='completed')assert.deepEqual(rows,[])
    else{
      assert.equal(rows.length,1)
      const row=rows[0]
      assert.ok(row.kind==='turnEnd')
      assert.equal(row.status,status)
      assert.equal(row.cause,status==='interrupted'?'interrupted':'agentDisconnected')
      assert.doesNotMatch(JSON.stringify(row),/SECRET/)
    }
  }
})

test('Timeline notices ignore invalid reset dates and keep raw agent responses out of diagnostics',()=>{
  for(const resetsAt of [-1,0,NaN,Infinity,9e15,'bad']){
    const result=turnResult({status:'failed',resetsAt,issue:{code:'SECRET',args:['SECRET']}})
    assert.equal(result.cause,'unknown')
    assert.equal(result.resetsAt,undefined)
    assert.doesNotMatch(JSON.stringify(timelineReport('turn.completed',result.cause)),/SECRET/)
  }
  assert.equal(turnResult({status:'failed',resetsAt:123456}).cause,'turnQuotaExhausted')
  assert.equal(turnGuidance('turnContextExceeded'),'timelineContext')
  assert.equal(turnGuidance('codexCompactionUnconfirmed'),'timelineCompaction')
  assert.equal(timelineReport('chat.send','serviceDisconnected').outcome,'unknown')
  let report=timelineReport('clipboard.writeText','clipboardUnavailable')
  for(let index=0;index<20;index++)report=timelineReport('clipboard.writeText','clipboardUnavailable',report)
  assert.equal(report.attempts.length,9)
})

import {blockTerminal,checkedLanguages,shellLabel} from '../../ui/src/chat/blockRecovery'

test('Code blocks keep shell detection failure distinct from a successful supported language list',()=>{
  assert.deepEqual(checkedLanguages({languages:['shell','sh','SH']}),['shell','sh'])
  for(const languages of [[],null,[{}],['bash','\n']])assert.throws(()=>checkedLanguages({languages}))
  assert.ok(shellLabel('sh')&&shellLabel('BASH')&&!shellLabel('mermaid'))
})

test('Code block verifies a lost terminal response and checks input receipt without repeating the command',async()=>{
  for(const intent of ['review','execute'] as const){
    const calls:Command[]=[]
    const target={environmentId:'env',workspaceId:'work',sessionId:'session',conversationId:'chat'}
    const controller=blockTerminal(target,async request=>{
      calls.push(request)
      if(calls.length<3)throw Object.assign(Error('SECRET'),{code:'serviceDisconnected'})
      if(request.action==='tabs.created')return {status:'created',result:{id:'term',name:'1',target,path:'/private-folder'}}
      return {status:'running',reviewPending:intent==='review',accepted:intent==='execute'}
    })
    await Promise.all([controller.start('SECRET',intent),controller.start('SECRET',intent)])
    assert.equal(controller.get().issue?.outcome,'unknown')
    assert.doesNotMatch(JSON.stringify(controller.get()),/SECRET|private-folder/)
    await controller.start('other',intent)
    const tab=await controller.recover()
    assert.equal(tab?.terminalId,'term')
    assert.deepEqual(calls.map(call=>call.action),['terminal.create','tabs.created','tabs.created','terminal.status'])
    for(const request of calls.slice(1))assert.equal(request.payload.operationId,calls[0].operationId)
    assert.deepEqual(controller.get(),{})
  }
})

test('A missing terminal receipt requires review, and identical requests reuse their operation',async()=>{
  const calls:Command[]=[]
  const controller=blockTerminal({environmentId:'env'},async request=>{
    calls.push(request)
    if(request.action==='terminal.create')throw Object.assign(Error('SECRET'),{code:'EACCES'})
    return {status:'missing'}
  })
  await controller.start('SECRET','execute')
  assert.equal(controller.get().issue?.outcome,'unchanged')
  await controller.recover()
  assert.equal(calls.length,2)
  await controller.start('SECRET','execute')
  assert.equal(calls[0].operationId,calls[2].operationId)
})

test('Code blocks reject a different conversation and never claim execution without an input receipt',async()=>{
  for(const foreign of [false,true]){
    const target={environmentId:'env',conversationId:'first'}
    const controller=blockTerminal(target,async request=>{
      if(request.action==='terminal.create')return {}
      if(request.action==='tabs.created')return {status:'created',result:{id:'term',name:'1',path:'/private-folder',
        target:foreign?{...target,conversationId:'second'}:target}}
      return {status:'running',reviewPending:false}
    })
    assert.equal(await controller.start('SECRET','execute'),undefined)
    assert.equal(controller.get().issue?.outcome,foreign?'unknown':'unavailable')
    assert.doesNotMatch(JSON.stringify(controller.get()),/SECRET|private-folder/)
  }
})

import {readToolOutput,checkedToolDiff,toolFailure} from '../../ui/src/chat/rows/toolRecovery'

test('Full tool output belongs to the exact conversation, item and visible excerpt',async()=>{
  const target={environmentId:'env',workspaceId:'work',sessionId:'session',conversationId:'past'}
  const item={itemId:'tool',output:'first'}
  const valid={itemId:'tool',conversationId:'past',output:'first line',cut:true}
  let calls=0
  assert.deepEqual(await readToolOutput(async request=>{
    calls++
    assert.equal(request.action,'chat.output')
    assert.deepEqual(request.payload,{itemId:'tool',inspectOutput:true})
    assert.deepEqual(request.target,target)
    return valid
  },target,item),{output:'first line',cut:true})
  assert.equal(calls,1)
  for(const invalid of [{itemId:'another'},{conversationId:'current'},{output:'different'},{output:'first'},{cut:1},{output:[]}]){
    await assert.rejects(readToolOutput(async()=>({...valid,...invalid}),target,item),error=>error instanceof ApplicationError&&error.issue.code==='invalidResponse')
  }
  const issue=toolFailure('chat.output','outputNotFound')
  assert.doesNotMatch(JSON.stringify(issue),/first line|past/)
})

test('Tool comparisons reject foreign paths, invalid word spans and inconsistent line counts',()=>{
  const item={name:'Edit',input:{file_path:'notes',old_string:'one note',new_string:'two notes'}}
  const valid=toolDiff(item)!
  assert.deepEqual(checkedToolDiff(valid,item),valid)
  for(const invalid of [{path:'foreign'},{added:99},{removed:-1},{blocks:null},
    {blocks:[{kind:'hunk',lines:[{kind:'+',text:'recorded',words:[{changed:true,text:'other'}]}]}],removed:0}]){
    assert.throws(()=>checkedToolDiff({...valid,...invalid},item))
  }
  const write={name:'mirai_file',input:{operation:'write',path:'notes',content:'new'}}
  assert.equal(toolDiff({...write,output:'{"previousUnavailable":true}'})?.replaced,true)
  assert.equal(toolDiff({...write,output:'{"created":true}'})?.replaced,undefined)
})

test('Subagentes · abrir a mesma chamada em outra conversa preserva posição e troca a origem',async t=>{
  const f=await tabFixture(t)
  const tab={kind:'subagent' as const,target:f.session,toolUseId:'agent',name:'Review'}
  await f.update(f.target,{open:tab})
  const first=f.keys()
  assert.ok(first.includes(tabKey(tab)))
  const {legacyConversation}=await import('./fixtures/legacy-conversation')
  const next={...tab,target:legacyConversation(f.store,f.session,'/clear','old')}
  await f.update(f.target,{open:next})
  const result=await f.call('tabs.read',f.scope) as TabStrip
  assert.deepEqual(f.keys(),first)
  assert.equal(result.selected,tabKey(tab))
  assert.deepEqual(result.tabs.find(item=>item.kind==='subagent'),next)
})

test('Subagentes · mantém o resumo só no sucesso e recusa vínculo ambíguo ou inválido',()=>{
  const target={environmentId:'env',workspaceId:'w',sessionId:'s',conversationId:'c',turnId:'t'}
  const event=(state:string,taskId='task',toolUseId='call')=>({target,operationId:'op',sequence:1,kind:'chat.task',
    payload:{state,taskId,toolUseId,description:'Review',summary:'summary',startedAt:10,at:20}})
  for(const state of ['failed','unfinished','stopped','running','unexpected']){
    const [task]=latestTasks([event(state)])
    assert.equal(task.state,state==='unexpected'?'unfinished':state)
    assert.equal(task.summary,undefined)
    assert.equal(subagentTab(task)?.target.turnId,undefined)
  }
  const completed=latestTasks([event('running'),event('completed')])
  assert.equal(completed.length,1)
  assert.equal(completed[0].summary,'summary')
  for(const call of ['', ' ', 'A'.repeat(257)])assert.equal(subagentTab(latestTasks([event('failed','task',call)])[0]),undefined)
  const duplicate=[event('failed'),event('completed','other')]
  assert.ok(latestTasks(duplicate).every(task=>!subagentTab(task)))
  assert.equal(taskHistory(duplicate,subagentTab(completed[0])!).task,undefined)
})

test('Subagentes · isola ambientes, atividades, sessões e conversas com a mesma chamada',()=>{
  const target={environmentId:'env',workspaceId:'w',sessionId:'s',conversationId:'c'}
  const tab={kind:'subagent' as const,target,toolUseId:'call',name:'Review'}
  const group=(scope:Target,text:string)=>[
    {target:scope,operationId:'op',sequence:1,kind:'chat.task',
      payload:{taskId:'task',toolUseId:'call',state:'failed',description:text}},
    {target:scope,operationId:'op',sequence:2,kind:'chat.item',payload:{kind:'text',text,parentId:'call',itemId:'a'}},
    {target:scope,operationId:'op',sequence:3,kind:'chat.item',payload:{kind:'text',text,parentId:'a',itemId:'b'}}]
  const others=['environmentId','workspaceId','sessionId','conversationId'].flatMap(key=>group({...target,[key]:'other'},'other'))
  assert.deepEqual(taskHistory(others,tab).rooted,[])
  const events=[...group(target,'own'),...others]
  assert.equal(latestTasks(events).length,5)
  const result=taskHistory(events,tab)
  assert.equal(result.task?.description,'own')
  assert.deepEqual(result.rooted.map(e=>[e.payload.text,e.payload.parentId]),[['own',undefined],['own','a']])
})

import {composerKey,draftFailure,readComposerDraft,retryDraft,writeComposerDraft,insertSnippet,takeComposerDraft} from '../../ui/src/chat/composerTarget'

test('Compositor mantém edição, migração e limpeza pendentes isoladas durante falha do armazenamento',t=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  const values=new Map<string,string>()
  let fail='quota'
  const storage={
    getItem:(key:string)=>values.get(key)??null,
    setItem(key:string,text:string){
      if(fail==='quota')throw new DOMException('SECRET','QuotaExceededError')
      values.set(key,text)
      if(fail==='lost')throw Error('SECRET')
    },
    removeItem(key:string){
      if(fail==='quota')throw new DOMException('SECRET','SecurityError')
      values.delete(key)
    },
  }
  Object.defineProperty(globalThis,'localStorage',{value:storage,configurable:true})
  t.after(()=>{
    if(previous)Object.defineProperty(globalThis,'localStorage',previous)
    else Reflect.deleteProperty(globalThis,'localStorage')
  })
  const target={environmentId:'env',sessionId:'test',conversationId:'draft-test'}
  const key=composerKey(target)
  values.set('mirai.draft.draft-test','anterior')
  assert.equal(readComposerDraft(target),'anterior')
  assert.equal(draftFailure(target)?.cause,'ENOSPC')
  writeComposerDraft(key,'SECRET editado')
  assert.equal(readComposerDraft(target),'SECRET editado')
  assert.equal(readComposerDraft({...target,conversationId:'other'}),'')
  assert.doesNotMatch(JSON.stringify(draftFailure(target)),/SECRET/)
  assert.equal(insertSnippet(target,'trecho').status,'failed')
  const settle=takeComposerDraft(target,'SECRET editado')
  fail='lost'
  retryDraft(target)
  assert.equal(draftFailure(target),undefined)
  assert.equal(values.has('mirai.draft.draft-test'),false)
  assert.equal(values.get('mirai.draft.'+key),'SECRET editado')
  assert.equal(readComposerDraft(target),'')
  settle(false)
  assert.equal(readComposerDraft(target),'SECRET editado')
  const accepted=takeComposerDraft(target,'SECRET editado')
  assert.equal(insertSnippet(target,'trecho').status,'confirmed')
  accepted(true)
  assert.equal(readComposerDraft(target),'trecho')
  fail='quota'
  writeComposerDraft(key,'')
  assert.equal(draftFailure(target)?.cause,'EACCES')
  assert.equal(readComposerDraft(target),'')
  fail=''
  retryDraft(target)
  assert.equal(values.size,0)
  assert.equal(draftFailure(target),undefined)
})

test('Compositor · valida recibo do envio original sem repetir mensagem ou imagens',async()=>{
  const target={environmentId:'env',workspaceId:'w',sessionId:'s',conversationId:'c'}
  const request=command('chat.send',target,{text:'PRIVATE',images:[{name:'PRIVATE'}]})
  for(const [status,outcome] of [['accepted',undefined],['queued',undefined],['pending','unknown'],['changed','changed'],
    ['missing','unchanged'],['foreign','unknown'],['unknown','unknown']] as const){
    const calls:Command[]=[]
    const issue=await submitCommand(async req=>{
      calls.push(req)
      return req.action==='chat.send'?{accepted:'invalid'}:{status}
    },request)
    assert.deepEqual(calls.map(c=>c.action),['chat.send','chat.sendStatus'])
    assert.deepEqual(calls[1].target,target)
    assert.deepEqual(calls[1].payload,{operationId:request.operationId})
    assert.equal(issue?.outcome,outcome)
    if(issue)assert.doesNotMatch(JSON.stringify(issue),/PRIVATE/)
  }
})

test('Compositor · consulta indisponível conserva a pendência e a causa sem expor a mensagem',async()=>{
  const request=command('chat.send',{environmentId:'env',workspaceId:'w',sessionId:'s',conversationId:'c'},{text:'PRIVATE'})
  const issue=await submitCommand(async req=>{throw Object.assign(Error('PRIVATE'),{code:req===request?'EACCES':'serviceDisconnected'})},request)
  assert.equal(issue?.cause,'EACCES')
  assert.equal(issue?.outcome,'unknown')
  assert.doesNotMatch(JSON.stringify(issue),/PRIVATE/)
  const checked=await verifySubmission(async req=>{
    assert.equal(req.action,'chat.sendStatus')
    assert.equal(req.payload.operationId,request.operationId)
    return {status:'missing'}
  },request,issue!)
  assert.equal(checked?.outcome,'unchanged')
  assert.equal(checked?.cause,'EACCES')
})

test('Compositor · limita a parada ao turno em andamento e não a repete na conferência',async()=>{
  const target={environmentId:'env',workspaceId:'w',sessionId:'s',conversationId:'c'}
  const started={target:{...target,turnId:'A'},kind:'turn.started',sequence:1,operationId:'x',payload:{}}
  const completed={...started,kind:'turn.completed',sequence:2}
  assert.equal(activeTurn([started]),'A')
  assert.equal(activeTurn([started,completed]),undefined)
  assert.equal(activeTurn([started,completed,{...started,target:{...target,turnId:'B'}}]),'B')
  const request=command('chat.stop',target,{expectedTurnId:'A'})
  const previous=submissionIssue('chat.stop','serviceDisconnected')
  for(const [status,outcome] of [['running','unchanged'],['changed','changed'],['pending','unknown'],['stopped',undefined],
    ['accepted','unknown'],['missing','unknown']] as const){
    const issue=await verifySubmission(async req=>{
      assert.equal(req.action,'chat.stopStatus')
      assert.deepEqual(req.payload,{operationId:request.operationId,expectedTurnId:'A'})
      return {status}
    },request,previous)
    assert.equal(issue?.outcome,outcome)
  }
})

test('Anexos · verifica formato, tamanho e limites antes de ler arquivos locais',()=>{
  const mb=2**20
  const image={type:'image/png',size:50*mb}
  assert.equal(attachmentRefusal(image,19,14*mb),undefined)
  assert.equal(attachmentRefusal(image,20,0),'upToImagesPerMessage')
  assert.equal(attachmentRefusal(image,19,14*mb+1),'imagesExceedMb')
  assert.equal(attachmentRefusal({...image,size:50*mb+1},0,0),'largerThanMb')
  assert.equal(attachmentRefusal({...image,size:0},0,0),'invalidImages')
  assert.equal(attachmentRefusal({...image,type:'image/svg+xml'},0,0),'unsupportedFormat')
  for(const [mime,data] of [['image/png','89504e470d0a1a0a'],['image/jpeg','ffd8ff'],
    ['image/gif','474946383961'],['image/webp','524946460000000057454250']]){
    assert.equal(attachmentHeader(Buffer.from(data,'hex'),mime),true)
    assert.equal(attachmentHeader(Buffer.from(data,'hex').subarray(1),mime),false)
  }
})

test('Anexos · isola a leitura por conversa e rejeita respostas de outra imagem',async()=>{
  const target={environmentId:'env',workspaceId:'w',sessionId:'s',conversationId:'c'}
  const item={id:'image',name:'review.gif',mediaType:'image/gif'}
  const data='R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='
  const reply={...item,data,conversationId:'c'}
  assert.deepEqual(checkedAttachments([item,item,{},null]),{list:[item],invalid:true})
  assert.deepEqual(checkedAttachments(undefined),{list:[],invalid:false})
  const blob=await readAttachment(async request=>{
    assert.equal(request.action,'chat.attachment')
    assert.deepEqual(request.target,target)
    assert.deepEqual(request.payload,{id:item.id,inspectAttachment:true})
    return reply
  },target,item)
  assert.equal(blob.type,'image/gif')
  assert.equal(Buffer.from(await blob.arrayBuffer()).toString('base64'),data)
  for(const extra of [{id:'other'},{name:'other'},{conversationId:'previous'},{mediaType:'image/png'},
    {data:null},{data:''},{data:'!@#='},{data:btoa('<html>')}])
    await assert.rejects(readAttachment(async()=>({...reply,...extra}),target,item))
})

test('Sugestões · conserva fontes independentes e repete somente a leitura do projeto recusado',async()=>{
  const target={environmentId:'e',workspaceId:'w'}
  const project={name:'Docs',projectId:'p',worktreeId:'t',reference:'main',state:'Pronta',path:'/area/worktrees/docs'}
  const reads:string[]=[]
  let values:SuggestionSource[]=[],blocked=true
  const reader=menuSources(target,'/area',async request=>{
    reads.push(request.target.worktreeId??request.action)
    assert.equal(request.payload.suggestions,true)
    if(request.action==='terminal.list')return {terminals:[]}
    if(request.action==='workspace.projects')return {projects:[project]}
    if(request.target.worktreeId){
      if(blocked)throw Object.assign(Error('PRIVATE'),{code:'EACCES'})
      return {path:project.path,files:['note.md'],truncated:true,inaccessible:1,partial:true}
    }
    return {path:'/area',files:['local.md'],truncated:false}
  },next=>{values=next})
  reader.mentions()
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(values.find(v=>v.project)?.cause,'EACCES')
  assert.equal(values.find(v=>v.key==='files:')?.items[0].insert,'@local.md ')
  const retry=values.find(v=>v.project)!.recover
  blocked=false
  retry()
  retry()
  await new Promise(resolve=>setImmediate(resolve))
  const partial=values.find(v=>v.project)!
  assert.equal(partial.truncated,true)
  assert.equal(partial.partial,true)
  assert.equal(partial.items[0].insert,'@worktrees/docs/note.md ')
  assert.deepEqual(reads,['files.list','workspace.projects','terminal.list','t','t'])
  assert.doesNotMatch(JSON.stringify(values),/PRIVATE/)
})

test('Sugestões · recusa caminhos inválidos e deixa de publicar ao fechar o menu',async()=>{
  assert.throws(()=>fileSuggestions({files:['../private'],path:'/area',truncated:false}))
  assert.throws(()=>fileSuggestions({files:['note'],path:'/other',truncated:false},{path:'/area',name:'Repo'}))
  const partial=fileSuggestions({files:['note.md','a"b.md'],path:'/area',truncated:false})
  assert.equal(partial.partial,true)
  assert.equal(partial.items.length,1)
  let published=0
  const reader=menuSources({environmentId:'e'},undefined,async()=>({files:['late'],path:'/area',truncated:false}),()=>{published++})
  reader.mentions()
  reader.dispose()
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(published,1)
})

test('Sugestões · comandos e habilidades não usam catálogo de outra conexão nem campos inválidos',()=>{
  const catalog={context:{provider:'claude'},status:'ready',commands:[{name:'review',description:'Review'}]}
  assert.equal(checkedCommands(catalog,'claude').commands[0].name,'review')
  assert.throws(()=>checkedCommands(catalog,'codex'))
  assert.throws(()=>checkedCommands({...catalog,commands:[{name:'bad\ncommand'}]},'claude'))
  assert.throws(()=>checkedCommands({...catalog,status:'empty'},'claude'))
  const skill={name:'audit',description:'Audit',path:'/skills/audit',scope:'project'}
  assert.equal(checkedSkills({skills:[skill],errors:1}).errors,1)
  assert.throws(()=>checkedSkills({skills:[skill,skill]}))
  assert.throws(()=>checkedSkills({skills:[{...skill,path:null}]}))
})

test('Fila · mantém a edição após recusa, conflito e saída da mensagem sem sobrescrever a fila',async()=>{
  const target={environmentId:'e',workspaceId:'w',sessionId:'s',conversationId:'edit'}
  const item={id:'a',attachments:[],text:'Original'}
  const calls:Command[]=[]
  const queue=queueController(target,async request=>{
    calls.push(request)
    if(request.action==='chat.queue.status')return {status:'waiting'}
    throw Object.assign(Error('PRIVATE'),{code:'EACCES'})
  })
  queue.start(item)
  queue.input(' ')
  await queue.save(item)
  assert.equal(queue.snapshot().issue?.cause,'theMessageCannotBeEmpty')
  assert.equal(calls.length,0)
  queue.input('Draft')
  await queue.save(item)
  assert.equal(queue.snapshot().issue?.outcome,'unchanged')
  assert.equal(queue.snapshot().editing?.text,'Draft')
  assert.doesNotMatch(JSON.stringify(queue.snapshot().issue),/Original|Draft|PRIVATE/)
  assert.deepEqual(calls[1].payload,{operationId:calls[0].operationId,action:'chat.queue.edit',id:item.id,expectedText:item.text,text:'Draft'})
  queue.review(item)
  const latest={...item,text:'Other'}
  assert.equal(editConflict(queue.snapshot().editing!,latest)?.outcome,'changed')
  assert.equal(editConflict(queue.snapshot().editing!)?.outcome,'changed')
  await queue.save(latest)
  await queue.save()
  assert.equal(calls.length,2)
  queue.review(latest)
  assert.equal(queue.snapshot().editing?.base,'Other')
  assert.equal(queue.snapshot().editing?.text,'Draft')
  queue.cancel()
})

test('Fila · verifica a mesma operação mesmo ao sair e voltar à conversa sem repetir envio',async()=>{
  const target={environmentId:'e',workspaceId:'w',sessionId:'s',conversationId:'send'}
  const item={id:'a',attachments:[],text:'Original'}
  const calls:Command[]=[]
  const queue=queueController(target,async request=>{
    calls.push(request)
    throw Object.assign(Error('PRIVATE'),{code:'serviceDisconnected'})
  })
  await Promise.all([queue.act('chat.queue.sendNow',item),queue.act('chat.queue.remove',item)])
  assert.equal(queue.snapshot().issue?.outcome,'unknown')
  queue.cancel()
  const resumed=queueController(target,async req=>{calls.push(req);return {status:'applied'}})
  assert.equal(resumed.snapshot().pending?.operationId,calls[0].operationId)
  assert.equal(queueController({...target,conversationId:'other'},async()=>({})).snapshot().pending,undefined)
  await resumed.review()
  assert.deepEqual(calls.map(c=>c.action),['chat.queue.sendNow','chat.queue.status','chat.queue.status'])
  assert.deepEqual(calls[2].payload,calls[1].payload)
  assert.equal(queue.snapshot().pending,undefined)
  assert.equal(queue.snapshot().issue,undefined)
})

test('Fila · remoção e retomada exigem decisão sobre a identidade e a ordem das mensagens',async()=>{
  const target={environmentId:'e',workspaceId:'w',sessionId:'s',conversationId:'resume'}
  const first={id:'a',attachments:[],text:'Original'}
  const calls:Command[]=[]
  const queue=queueController(target,async request=>{
    calls.push(request)
    if(request.action==='chat.queue.status')return {status:request.payload.action==='chat.queue.remove'?'gone':'changed'}
    return {resumed:'bad response'}
  })
  await queue.act('chat.queue.remove',first)
  assert.equal(queue.snapshot().gone,true)
  assert.equal(queue.snapshot().issue?.outcome,'changed')
  queue.review()
  await queue.resume([first,{...first,id:'b'}])
  assert.deepEqual(calls[2].payload,{expectedIds:['a','b']})
  assert.equal(queue.snapshot().issue?.outcome,'changed')
  queue.review()
  assert.equal(calls.length,4)
})

test('Modo · reconsulta só a troca original sem ampliar acesso duas vezes ou afetar outra conversa',async()=>{
  const target={environmentId:'e',workspaceId:'w',sessionId:'s',conversationId:'mode'}
  const calls:Command[]=[]
  const mode=modeController(target,async request=>{
    calls.push(request)
    throw Object.assign(Error('PRIVATE'),{code:'EACCES'})
  })
  await mode.change('full-access','ask-for-approval')
  assert.equal(mode.snapshot().issue?.outcome,'unknown')
  assert.doesNotMatch(JSON.stringify(mode.snapshot().issue),/PRIVATE/)
  await mode.change('full-access','ask-for-approval')
  assert.equal(calls.length,2)
  assert.deepEqual(calls[0].payload,{accessMode:'full-access',expectedMode:'ask-for-approval',expectedNextMode:null})
  assert.equal(modeController({...target,conversationId:'other'},async()=>({})).snapshot().issue,undefined)
  const reopened=modeController(target,async request=>{
    calls.push(request)
    return {status:'applied',accessMode:'ask-for-approval',nextAccessMode:'full-access',hasProviderSession:true,connected:true}
  })
  await reopened.review()
  assert.equal(mode.snapshot().issue,undefined)
  assert.deepEqual(calls.map(r=>r.action),['session.setAccessMode','session.accessStatus','session.accessStatus'])
  for(const check of calls.slice(1))assert.deepEqual(check.payload,{operationId:calls[0].operationId,...calls[0].payload})
})

test('Modo · preserva acesso confirmado ao cancelar um agendamento e exige revisão após corrida',async()=>{
  const target={environmentId:'e',workspaceId:'w',sessionId:'s',conversationId:'scheduled'}
  const calls:Command[]=[]
  const mode=modeController(target,async request=>{
    calls.push(request)
    if(request.action==='session.setAccessMode')throw Object.assign(Error(),{code:'deliveryStateChanged'})
    return {status:'changed',accessMode:'full-access',nextAccessMode:null,hasProviderSession:true,connected:true}
  })
  await mode.change('ask-for-approval','ask-for-approval','full-access')
  assert.deepEqual(calls[0].payload,{accessMode:'ask-for-approval',expectedMode:'ask-for-approval',expectedNextMode:'full-access'})
  assert.equal(mode.snapshot().issue?.outcome,'changed')
  assert.deepEqual(mode.snapshot().selection,{current:'full-access',next:null})
  await mode.review()
  assert.equal(calls.length,2)
})

test('Modo · rejeita confirmação incompatível e distingue agente desconectado de sessão nova',async()=>{
  for(const hasProviderSession of [true,false]){
    const target={environmentId:'e',workspaceId:'w',sessionId:'s',conversationId:'verifyMode'}
    let accessMode='full-access'
    const mode=modeController(target,async request=>request.action==='session.setAccessMode'?{accessMode}:
      {status:'applied',accessMode,nextAccessMode:null,connected:false,hasProviderSession})
    await mode.change('ask-for-approval','full-access')
    assert.equal(mode.snapshot().issue?.outcome,'unknown')
    assert.equal(mode.snapshot().issue?.cause,'invalidResponse')
    accessMode='ask-for-approval'
    await mode.review()
    assert.equal(!!mode.snapshot().reconnect,hasProviderSession)
    await mode.review()
    assert.equal(mode.snapshot().issue,undefined)
  }
})

test('Seletor · distingue instantâneo vazio, catálogo vazio e retorno inválido por agente e revisão',()=>{
  const scope={provider:'claude',catalogRevision:'v1'}
  const row={value:'model',displayName:'Label',efforts:['max']}
  assert.equal(checkedCatalog(scope,'claude','v1',true),scope)
  assert.throws(()=>checkedCatalog(scope,'claude','v1',false))
  assert.deepEqual(checkedCatalog({...scope,models:[]},'claude','v1',false).models,[])
  for(const payload of [{models:[row],provider:'codex'},{models:[row],catalogRevision:'v2'},{models:[row,row]},
    {models:[{...row,efforts:['SECRET']}]},{models:[row],effortConfirmedAt:{model:-1}}])
    assert.throws(()=>checkedCatalog({...scope,...payload},'claude','v1',false))
})

test('Seletor · verifica recibo após reabertura sem repetir a configuração nem vazar nomes',async()=>{
  const target={environmentId:'e',workspaceId:'w',sessionId:'s',conversationId:'config'}
  const choice={provider:'claude' as const,model:'private',effort:'max' as const}
  const expected={provider:'claude' as const,model:'legacy'}
  const requests:Command[]=[]
  const control=configurationController(target,async request=>{
    requests.push(request)
    throw Object.assign(Error('SECRET'),{code:'serviceDisconnected'})
  })
  assert.equal(await control.apply(choice,expected,'A'),false)
  assert.equal(control.snapshot().issue?.outcome,'unknown')
  assert.equal(control.snapshot().selection?.effort,'max')
  assert.doesNotMatch(JSON.stringify(control.snapshot().issue),/private|legacy|SECRET/)
  await control.apply(choice,expected,'B')
  assert.equal(requests.length,2)
  assert.deepEqual(requests[0].payload.expected,{...expected,effort:null})
  const reopened=configurationController(target,async request=>{requests.push(request);return {status:'applied'}})
  assert.equal(await reopened.review(),true)
  assert.equal(control.snapshot().issue,undefined)
  assert.deepEqual(requests.map(r=>r.action),['chat.configure','chat.configurationStatus','chat.configurationStatus'])
  for(const read of requests.slice(1))assert.deepEqual(read.payload,{operationId:requests[0].operationId,...requests[0].payload})
})

test('Seletor · esforço incorreto não confirma a escolha e exige revisão após alteração concorrente',async()=>{
  const target={environmentId:'e',workspaceId:'w',sessionId:'s',conversationId:'changedModel'}
  const choice={provider:'claude' as const,model:'opus',effort:'max' as const}
  const requests:Command[]=[]
  const control=configurationController(target,async request=>{
    requests.push(request)
    return request.action==='chat.configure'?{...choice,effort:'low'}:{status:'changed'}
  })
  assert.equal(await control.apply(choice,{provider:'claude',model:'legacy'}),false)
  assert.equal(control.snapshot().issue?.outcome,'changed')
  assert.equal(control.snapshot().issue?.cause,'invalidResponse')
  await control.review()
  assert.equal(control.snapshot().issue,undefined)
  assert.equal(requests.length,2)
})

test('Troca · resposta perdida verifica a revisão exata sem enviar nem aceitar outro destino',async()=>{
  const target={environmentId:'e',workspaceId:'w',sessionId:'s',conversationId:'preview'}
  const choice={provider:'codex' as const,model:'private',effort:'high' as const}
  const calls:Command[]=[]
  const transfer=handoffController(target,async request=>{
    calls.push(request)
    if(request.action==='handoff.prepare')throw Object.assign(Error('SECRET'),{code:'serviceDisconnected'})
    return {id:request.payload.id,source:'claude',state:'ready',configuration:{...choice,model:'other'},resume:false}
  })
  assert.equal(await transfer.run('handoff.prepare',choice,choice,'claude'),undefined)
  assert.equal(transfer.snapshot().issue?.outcome,'unknown')
  assert.doesNotMatch(JSON.stringify(transfer.snapshot().issue),/SECRET|other|private/)
  const reopened=handoffController(target,async request=>{
    calls.push(request)
    return {id:request.payload.id,source:'claude',state:'ready',configuration:choice,resume:true}
  })
  assert.deepEqual(await reopened.recover(),{id:calls[0].operationId,choice,resume:true})
  assert.deepEqual(calls.map(call=>call.action),['handoff.prepare','handoff.status','handoff.status'])
  assert.equal(calls[1].payload.id,calls[0].operationId)
  assert.deepEqual(calls[1].payload,calls[2].payload)
})

test('Troca · cancelar só repete por decisão explícita e preserva o identificador original',async()=>{
  const target={environmentId:'e',workspaceId:'w',sessionId:'s',conversationId:'cancel'}
  const calls:Command[]=[]
  const transfer=handoffController(target,async request=>{
    calls.push(request)
    if(calls.length===1)throw Object.assign(Error(),{code:'EACCES'})
    return request.action==='handoff.cancel'?{state:'cancelled'}:{state:'ready',id:'preview',resume:false}
  })
  await transfer.run('handoff.cancel',{id:'preview'})
  assert.equal(transfer.snapshot().issue?.outcome,'unchanged')
  await transfer.run('handoff.confirm',{id:'preview',mode:'summary'})
  assert.equal(calls.length,2)
  await transfer.recover()
  assert.equal(transfer.snapshot().issue,undefined)
  assert.deepEqual(calls.map(call=>call.action),['handoff.cancel','handoff.status','handoff.cancel'])
  assert.ok(calls.every(call=>call.payload.id==='preview'))
})

test('Troca · consulta entrega pendente e conferência recusada sem reenviar contexto',async()=>{
  const target={environmentId:'e',workspaceId:'w',sessionId:'s',conversationId:'delivery'}
  const calls:Command[]=[]
  const transfer=handoffController(target,async request=>{
    calls.push(request)
    if(calls.length===1||calls.length===4)throw Object.assign(Error(),{code:'serviceDisconnected'})
    return {state:calls.length===2?'pending':calls.length===6?'delivered':'uncertain',id:'review'}
  })
  await transfer.run('handoff.confirm',{id:'review',mode:'history'},{provider:'codex',model:'gpt'},'claude')
  assert.equal(transfer.snapshot().issue?.outcome,'unknown')
  await transfer.recover()
  assert.equal(transfer.snapshot().issue,undefined)
  await transfer.run('handoff.check',{id:'review'})
  assert.equal(transfer.snapshot().issue?.outcome,'unchanged')
  await transfer.recover()
  assert.equal(transfer.snapshot().issue,undefined)
  assert.deepEqual(calls.map(call=>call.action),['handoff.confirm','handoff.status','handoff.status','handoff.check','handoff.status','handoff.check'])
})

test('Aprovação · verifica uma única resposta por conversa sem conceder permissão adicional',async()=>{
  const target={environmentId:'e',workspaceId:'w',sessionId:'s',conversationId:'approval'}
  const calls:Command[]=[]
  const card=responseController(target,async request=>{
    calls.push(request)
    throw Object.assign(Error('SECRET'),{code:'serviceDisconnected'})
  })
  await card.respond('request',{decision:'deny',message:'private'},'task')
  assert.equal(card.snapshot()[0].issue?.outcome,'unknown')
  assert.equal(card.snapshot()[0].reason,'private')
  assert.doesNotMatch(JSON.stringify(card.snapshot()[0].issue),/SECRET|private|task|deny/)
  const subagent=responseController(target,async request=>{
    calls.push(request)
    return {status:'applied',state:'denied'}
  })
  assert.equal(subagent.snapshot()[0].agentId,'task')
  await subagent.respond('request',{decision:'allowSession'})
  assert.equal(responseController({...target,conversationId:'other'},async()=>({})).snapshot().length,0)
  await subagent.review('request',false)
  assert.equal(card.snapshot()[0].closed,true)
  assert.equal(card.snapshot()[0].reason,undefined)
  card.forget('request')
  assert.equal(card.snapshot().length,0)
  assert.deepEqual(calls.map(r=>r.action),['chat.respond','chat.responseStatus','chat.responseStatus'])
  assert.deepEqual(calls[1].payload,{operationId:calls[0].operationId,...calls[0].payload})
  assert.deepEqual(calls[2].payload,calls[1].payload)
})

test('Aprovação · encerramento concorrente e expiração impedem repetir a autorização',async()=>{
  for(const status of ['expired','missing','changed']){
    const target={environmentId:'e',workspaceId:'w',sessionId:'s',conversationId:status}
    const calls:Command[]=[]
    const card=responseController(target,async request=>{
      calls.push(request)
      if(request.action==='chat.respond')throw Object.assign(Error(),{code:'requestNotFound'})
      return {status,...status==='changed'&&{state:'denied'}}
    })
    await card.respond('expired',{decision:'allowSession'})
    assert.equal(card.snapshot()[0].issue?.outcome,'changed')
    assert.equal(card.snapshot()[0].closed,true)
    await card.review('expired',true)
    await card.respond('expired',{decision:'allow'})
    assert.equal(calls.length,2)
    card.forget('expired')
  }
})

test('Aprovação · recibo de outro escopo não libera a decisão e revisão não escreve',async()=>{
  const target={environmentId:'e',workspaceId:'w',sessionId:'s',conversationId:'scope'}
  const calls:Command[]=[]
  const card=responseController(target,async request=>{
    calls.push(request)
    if(request.action==='chat.respond')return {state:'allowedSession'}
    return calls.length===2?{status:'applied',state:'allowedSession'}:{status:'pending'}
  })
  await card.respond('scope',{decision:'allow'})
  assert.equal(card.snapshot()[0].issue?.outcome,'unknown')
  await card.review('scope',true)
  assert.equal(card.snapshot()[0].issue?.outcome,'unchanged')
  await card.review('scope',true)
  assert.equal(card.snapshot().length,0)
  assert.equal(calls.filter(r=>r.action==='chat.respond').length,1)
})

test('Perguntas · respeita nomes arbitrários, múltiplas escolhas e omite opcionais sem texto',()=>{
  const rows=questionsOf({questions:[
    {question:'__proto__',multiSelect:true,options:[{label:'PDF'},{label:'SVG'}]},
    {question:'constructor',options:[{label:'HTML'}]},{question:'toString',required:false,options:[]}
  ]})
  let draft=emptyAnswers()
  draft=pickAnswer(draft,rows[0],'PDF')
  draft=pickAnswer(draft,rows[0],'SVG')
  draft=typeAnswer(draft,rows[0],'  TXT ')
  draft=pickAnswer(draft,rows[1],'HTML')
  draft=typeAnswer(draft,rows[1],'Other')
  draft=typeAnswer(draft,rows[2],'  ')
  const answers=collectAnswers(draft,rows)
  assert.deepEqual(Object.entries(answers),[['__proto__',['PDF','SVG','TXT']],['constructor',['Other']]])
  assert.equal(Object.hasOwn(answers,'toString'),false)
  assert.deepEqual(questionsOf({questions:[rows[1],rows[1]]}),[])
  assert.deepEqual(questionsOf({questions:[{question:' ',options:[]}]}),[])
})

test('Perguntas · preserva marcação e texto entre abas e não duplica a resposta de confirmação perdida',async()=>{
  const target={environmentId:'e',workspaceId:'w',sessionId:'s',conversationId:'answers'}
  const calls:Command[]=[]
  const card=responseController(target,async request=>{
    calls.push(request)
    throw Object.assign(Error('PRIVATE'),{code:'serviceDisconnected'})
  })
  const rows=questionsOf({questions:[{question:'Format',options:[{label:'CSV'}],multiSelect:true}]})
  const draft=typeAnswer(pickAnswer(emptyAnswers(),rows[0],'CSV'),rows[0],'SECRET')
  card.edit('a',draft)
  const reopened=responseController(target,async request=>{
    calls.push(request)
    return {status:'applied',state:'answered'}
  })
  assert.equal(reopened.snapshot()[0].draft,draft)
  await card.respond('a',{answers:collectAnswers(draft,rows)})
  assert.equal(card.snapshot()[0].issue?.outcome,'unknown')
  assert.doesNotMatch(JSON.stringify(card.snapshot()[0].issue),/SECRET|PRIVATE|Format|CSV/)
  reopened.edit('a',emptyAnswers())
  assert.equal(card.snapshot()[0].draft,draft)
  await reopened.respond('a',{answers:{}})
  await reopened.review('a',false)
  assert.deepEqual(calls.map(item=>item.action),['chat.respond','chat.responseStatus','chat.responseStatus'])
  assert.deepEqual(calls[2].payload,{operationId:calls[0].operationId,...calls[0].payload})
  assert.equal(card.snapshot()[0].draft,undefined)
  card.forget('a')
})

test('Perguntas · revisar a escolha por número não envia e expiração permite copiar o texto antes de dispensar',async()=>{
  const target={environmentId:'e',workspaceId:'w',sessionId:'s',conversationId:'shortcut'}
  const rows=questionsOf({questions:[{question:'Format',options:[{label:'TXT'},{label:'HTML'}]}]})
  const calls:Command[]=[]
  const card=responseController(target,async request=>{
    calls.push(request)
    if(request.action==='chat.respond')throw Object.assign(Error(),{code:'invalidAnswer'})
    return {status:'pending'}
  })
  const draft=pickAnswer(emptyAnswers(),rows[0],'HTML')
  card.edit('a',draft)
  await card.respond('a',{answers:collectAnswers(draft,rows)})
  assert.equal(card.snapshot()[0].issue?.outcome,'unchanged')
  await card.review('a',true)
  assert.equal(card.snapshot()[0].draft?.reviewed,true)
  card.forget('a')
  assert.equal(card.snapshot()[0].issue?.cause,'questionClosedBeforeSending')
  assert.equal(draftText(card.snapshot()[0].draft),'Format\nHTML')
  await card.review('a',false)
  assert.equal(card.snapshot().length,0)
  assert.equal(calls.length,2)
})

test('Status · valida sessão e conta sem aceitar outro destino ou expor credenciais no diagnóstico',async()=>{
  const info={threadId:'private-thread',context:{provider:'codex',threadId:'private-thread'},cwd:'/PRIVATE',model:'PRIVATE',
    account:'SECRET',contextUsage:{used:0,window:100}}
  assert.throws(()=>checkedStatus({...info,threadId:'other'}))
  assert.throws(()=>checkedStatus({...info,contextUsage:{used:-3}}))
  assert.equal(checkedStatus(info).account,undefined)
  assert.equal(checkedStatus(info).tokens?.used,0)
  const panel=statusController({environmentId:'e',sessionId:'s'},'codex',async()=>info)
  await panel.read('status.read')
  assert.equal(panel.snapshot()['status.read'].issue?.cause,'statusAccountUnavailable')
  assert.doesNotMatch(statusDiagnostic('codex',panel.snapshot()),/private|PRIVATE|SECRET|100/)
})

test('Status · separa falha de sessão, cota ausente, leitura anterior e saldo zero',async()=>{
  let step=0
  const calls:Command[]=[]
  const panel=statusController({environmentId:'e',sessionId:'s'},'codex',async req=>{
    calls.push(req)
    if(step===1)throw Object.assign(Error('SECRET'),{code:'serviceDisconnected'})
    if(req.action==='chat.codexComposer')return {threadId:'thread',context:{provider:'codex',threadId:'thread'},model:'model',account:'chatgpt'}
    return {subscription:step===3?null:{provider:'codex',updatedAt:123,status:step===2?'stale':'available',
      windows:[],balances:[{label:'secret-label',value:0,unit:'credits'}]}}
  })
  await panel.read('status.read')
  await panel.read('usage.read')
  assert.equal(panel.snapshot()['usage.read'].value?.balances[0].value,0)
  step=1
  await panel.read('status.read')
  assert.ok(panel.snapshot()['status.read'].stale)
  assert.equal(panel.snapshot()['status.read'].value?.account,undefined)
  assert.equal(panel.snapshot()['status.read'].value?.threadId,'')
  assert.equal(panel.snapshot()['usage.read'].value?.balances.length,1)
  await panel.read('usage.read')
  assert.equal(panel.snapshot()['usage.read'].value,undefined)
  step=2
  await panel.read('usage.read')
  assert.equal(panel.snapshot()['usage.read'].issue?.cause,'usageStale')
  assert.equal(panel.snapshot()['usage.read'].value?.balances[0].value,0)
  step=3
  await panel.read('usage.read')
  assert.equal(panel.snapshot()['usage.read'].value,null)
  assert.equal(panel.snapshot()['usage.read'].issue,undefined)
  assert.equal(calls.filter(req=>req.action==='chat.codexComposer').length,2)
})

test('Status · ignora leituras repetidas em andamento e respostas após fechar o painel',async()=>{
  let calls=0
  const panel=statusController({environmentId:'e',sessionId:'s'},'claude',async()=>{
    calls++
    return {subscription:null}
  })
  const first=panel.read('usage.read')
  void panel.read('usage.read')
  void panel.read('status.read')
  panel.stop()
  await first
  assert.equal(calls,1)
  assert.equal(panel.snapshot()['usage.read'].value,undefined)
})

test('Skills retain only a previous nonempty list on transport failure and discard it after invalidation',()=>{
  const skills=[{name:'audit',path:'/private-folder/SECRET',scope:'user',description:'test'}]
  const snapshot={...checkedSkills({skills,errors:2,context:{provider:'codex'}}),updated:10}
  assert.equal(snapshot.errors,2)
  const stale=failedSkills(snapshot,'serviceDisconnected')
  assert.deepEqual(stale,{skills,updated:10,cause:'serviceDisconnected'})
  for(const cause of ['EACCES','invalidResponse','agentNativeCommandContextChanged','codexSessionUnavailable']){
    const invalid:ReturnType<typeof failedSkills>=failedSkills(stale,cause)
    assert.deepEqual(invalid,{skills:[],cause})
    assert.deepEqual(failedSkills(invalid,'ETIMEDOUT').skills,[])
  }
  assert.deepEqual(failedSkills({skills:[],updated:12},'ECONNRESET'),{skills:[],cause:'ECONNRESET'})
  assert.throws(()=>checkedSkills({skills,context:{provider:'claude'}}))
  assert.throws(()=>checkedSkills({skills,errors:-1}))
  assert.deepEqual(checkedSkills({skills:[],errors:1}),{skills:[],errors:1})
  const report=skillFailure('codex','skills.list','codexSkillUnavailable')
  assert.equal(report.intent,'skillsPanel')
  assert.doesNotMatch(JSON.stringify(report),/SECRET|private-folder|audit/)
})

test('MCP verifies catalog ownership and removes server error details and URLs before rendering',()=>{
  const server={name:'projects',state:'failed',tools:[],resources:[],templates:[],editable:false,
    error:'SECRET /private-folder/',origin:'https://name:SECRET@host/private-folder/?token=abcdef'}
  const context={provider:'codex',threadId:'t1',connectionId:'c1'}
  const managed={mode:'manage',context,servers:[server],partial:true}
  const catalog=checkedMcp(managed,'codex')
  assert.equal(catalog.partial,true)
  assert.equal(catalog.servers[0].state,'failed')
  assert.ok(catalog.servers[0].error)
  assert.doesNotMatch(JSON.stringify(catalog),/SECRET|private-folder|abcdef/)
  assert.throws(()=>checkedMcp(managed,'claude'))
  assert.throws(()=>checkedMcp({...managed,context:{...context,threadId:''}},'codex'))
  assert.throws(()=>checkedMcp({...managed,servers:[server,server]},'codex'))
  assert.throws(()=>checkedMcp({...managed,partial:1},'codex'))
  assert.throws(()=>checkedMcp({...managed,servers:[{...server,tools:'bad'}]},'codex'))
  assert.equal(checkedMcp({...managed,servers:[server,{...server,environmentId:'other'}]},'codex').servers.length,2)
  const configured={mode:'configured',servers:[{name:'sample',origin:'stdio',tools:[]}],profileOnly:true,mcpCommand:false}
  assert.equal(checkedMcp(configured,'opencode').servers[0].origin,'stdio')
  assert.throws(()=>checkedMcp(configured,'codex'))
  assert.deepEqual(checkedMcp({mode:'inspect',servers:[]},'claude').servers,[])
})

test('MCP reload requires a matching confirmation and stale lists are limited to transient failures',()=>{
  const context={provider:'codex',threadId:'one',connectionId:'two'} as const
  checkMcpReload({context,reloaded:true},context)
  assert.throws(()=>checkMcpReload({context},context))
  assert.throws(()=>checkMcpReload({context:{...context,connectionId:'other'},reloaded:true},context))
  assert.throws(()=>checkMcpReload({context:{...context,threadId:'other'},reloaded:true},context))
  assert.equal(mcpFailure('codex','serviceDisconnected',true).outcome,'unknown')
  assert.equal(mcpFailure('claude','EACCES').operation,'chat.agentMcp')
  assert.equal(keepMcp('serviceDisconnected'),true)
  for(const cause of ['agentNativeCommandContextChanged','agentMcpReadFailed','invalidResponse','EACCES'])
    assert.equal(keepMcp(cause),false)
})

test('MCP access rejects unrelated sessions, credentials and unsafe authorization links',()=>{
  const context={provider:'codex',connectionId:'one',threadId:'two'} as const
  checkMcpContext({context},context)
  assert.throws(()=>checkMcpContext({context:{...context,threadId:'other'}},context))
  assert.throws(()=>checkMcpContext({context:{...context,connectionId:'other'}},context))
  for(const url of ['javascript:alert(1)','file:///x','https://u:SECRET@example.invalid/login',
    'http://example.invalid/login','https://example.invalid/\nlogin','https://example.invalid\\login',null])
    assert.throws(()=>mcpLoginUrl(url))
  for(const url of ['https://example.invalid/login','http://localhost:3210/signin','http://127.0.0.1/login'])
    assert.equal(mcpLoginUrl(url),url)
})

test('MCP resource validates content and URI without exposing metadata from errors',()=>{
  const uri='local://projects'
  assert.equal(mcpResourceText({contents:[{uri,text:'ok',secret:'SECRET'},{blob:'b2s='}]},uri),'ok\nb2s=')
  assert.equal(mcpResourceText({contents:[]},uri),'')
  for(const data of [{error:'SECRET',contents:[]},{isError:true,contents:[{text:'SECRET'}]},
    {contents:[{uri:'other',text:'SECRET'}]},{contents:[{blob:'??'}]},{contents:[{text:'SECRET',blob:'YWJj'}]}])
    assert.throws(()=>mcpResourceText(data,uri))
})

test('MCP profile verification distinguishes target state from concurrent edits without another write',()=>{
  const before={name:'fixture',enabled:true,version:'a',editable:true,resources:[],templates:[],tools:[]}
  assert.equal(mcpToggleOutcome(before,{...before,enabled:false,version:'b'}),'applied')
  assert.equal(mcpToggleOutcome(before,{...before,version:'b'}),'changed')
  assert.equal(mcpToggleOutcome(before,before),'unchanged')
  assert.equal(mcpToggleOutcome(before,undefined),'changed')
  assert.equal(mcpToggleOutcome(before,{...before,environmentId:'other',enabled:false}),'changed')
  const unknown=mcpAccessFailure('mcp.toggle','serviceDisconnected','unknown')
  const report=mcpAccessFailure('mcp.toggle',unknown.cause,'unchanged',unknown)
  assert.deepEqual(report.attempts,[{operation:'mcp.toggle',result:'failed'},{operation:'mcp.list',result:'ok'}])
})

test('MCP tools reject malformed arguments and unsafe destinations without leaving the renderer',async()=>{
  const context={provider:'codex',connectionId:'one',threadId:'two'} as const
  const tool={name:'lookup',readOnly:true,schema:{required:['id'],properties:{id:{type:'integer'}}}}
  const server={name:'projects',tools:[tool],state:'connected'}
  const calls:Command[]=[]
  const controller=mcpToolController({environmentId:'test'},async request=>{calls.push(request);return {context,contents:[{text:'ok'}]}})
  for(const denied of [{...server,state:'disabled'},{...server,error:'failed'},{...server,tools:[tool,tool]}]){
    assert.equal(readableTool(denied,tool),false)
    await controller.bind(denied,tool,context).execute()
  }
  const write={...tool,readOnly:false}
  await controller.bind({...server,tools:[write]},write,context).execute()
  const row=()=>controller.bind(server,tool,context)
  for(const value of ['null','[1]','{"id":','{}','{"id":false}']){
    row().edit(value)
    await row().execute()
    assert.ok(row().invalid)
    assert.equal(row().text,value)
  }
  assert.equal(calls.length,0)
  row().edit('{"id":407}')
  await row().execute()
  assert.equal(calls.length,1)
  assert.deepEqual(calls[0].payload.expectedSchema,tool.schema)
  assert.match(row().result??'',/ok/)
  assert.equal(controller.bind({...server,name:'other'},tool,context).text,'{}')
  assert.equal(controller.bind(server,tool,{...context,threadId:'other'}).result,undefined)
})

test('MCP tool reads preserve later edits and never replay a failed request during review',async()=>{
  const context={provider:'codex',connectionId:'one',threadId:'two'} as const
  const tool={name:'read',readOnly:true}
  const server={name:'reports',state:'connected',tools:[tool]}
  let release!:(value:Data)=>void
  let sends=0
  const controller=mcpToolController({environmentId:'test'},async()=>{
    sends++
    return new Promise<Data>(resolve=>{release=resolve})
  })
  const row=()=>controller.bind(server,tool,context)
  const first=row().execute()
  await row().execute()
  assert.equal(sends,1)
  row().edit('{"id":409}')
  release({context,contents:[{text:'older'}]})
  await first
  assert.equal(row().result,undefined)
  assert.equal(row().stale,true)
  for(const response of [{context,isError:true,contents:[{text:'SECRET'}]},{context,contents:'SECRET'},{context:{...context,connectionId:'other'},contents:[]}]){
    const pending=row().execute()
    release(response)
    await pending
    assert.ok(row().issue)
    assert.doesNotMatch(JSON.stringify(row().issue),/SECRET|409|reports/)
    const count:number=sends
    await row().execute()
    row().review()
    assert.equal(sends,count)
    assert.equal(row().text,'{"id":409}')
  }
})

test('Ajustes verificam a alteração pedida, remoções, comentários e atualizações paralelas',()=>{
 const change={doc:'settings' as const,base:'{"editor.fontSize":14}',next:'{"editor.wordWrap":"on"}'}
 assert.ok(confirmsChange(change,'{"editor.wordWrap":"on","other":1}'))
 assert.ok(!confirmsChange(change,'{"editor.fontSize":14,"editor.wordWrap":"on"}'))
 assert.ok(!confirmsChange({...change,next:'{/*comment*/"editor.fontSize":14}'},change.base))
 assert.ok(!confirmsChange({...change,next:'{"editor.fontSize":0}'},'{"editor.fontSize":0}'))
})

test('Ajustes confirmam resposta perdida, rejeitam par incompleto e verificam sem gravar',async t=>{
 const base={settings:'{}',keys:'[]'}
 const next={settings:'{"editor.fontSize":18}',keys:'[{"key":"f7","command":"test"}]'}
 const disk={...base}
 let writes=0,offline=true
 const api={
  savePreferenceFile:async()=>{writes++;return {text:'{}',conflicts:[]}},
  savePreferencePair:async()=>{writes++;throw Error('SECRET')},
  openPreferences:async(_s:string,_k:string,init:boolean)=>{
   assert.equal(init,false)
   if(offline)throw Error('SECRET')
   return {...disk}
  },
 }
 for(const [key,value] of Object.entries({window:{mirai:api,dispatchEvent:()=>true},document:{documentElement:{lang:'en'}}})){
  const old=Object.getOwnPropertyDescriptor(globalThis,key)
  Object.defineProperty(globalThis,key,{configurable:true,value})
  t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else Reflect.deleteProperty(globalThis,key)})
 }
 const outcomes:string[]=[]
 const fail=(_:unknown,issue?:{outcome:string})=>{
  assert.doesNotMatch(JSON.stringify(issue),/SECRET|editor.fontSize/)
  outcomes.push(issue!.outcome)
 }
 assert.equal(await saveProfileDocument('settings',next.settings,base.settings,undefined,fail),false)
 offline=false
 assert.equal(await saveProfileDocument('settings',next.settings,base.settings,undefined,fail,'preferences',true),false)
 assert.equal(writes,1)
 disk.settings=next.settings
 assert.equal(await saveProfilePair(next,base,'shortcuts',fail),false)
 disk.keys=next.keys
 assert.equal(await saveProfilePair(next,base,'shortcuts',fail,true),true)
 assert.equal(writes,2)
 assert.deepEqual(outcomes,['unknown','unchanged','changed'])
})

test('Preference reset retains an uncertain result and checks both files without replaying a write',async()=>{
  const base={settings:'{"editor.fontSize":17}',keys:'[{}]'}
  const request:ResetRequest={scope:'global',page:'advanced',title:'Reset',shortcuts:true,
    change:{count:2,expands:false,base,next:{settings:'{}',keys:'[]'}}}
  const calls:boolean[]=[]
  const controller=resetController(()=>base,async(_,verify)=>{
    calls.push(verify)
    if(calls.length===1)throw Error('SECRET /private-folder/')
    if(calls.length===2)return {intent:'settings',operation:'preferences:pair',outcome:'unknown',cause:'serviceDisconnected',
      attempts:[{operation:'preferences:open',result:'failed'}]}
  })
  assert.equal(requiresResetReview(request),true)
  const first=controller.run(request)
  await controller.run(request)
  await first
  assert.equal(controller.snapshot().advanced?.issue?.outcome,'unknown')
  assert.equal(controller.snapshot().advanced?.issue?.operation,'preferences:pair')
  assert.doesNotMatch(JSON.stringify(controller.snapshot().advanced?.issue),/SECRET|private-folder/)
  await controller.run({...request})
  await controller.run(request)
  assert.equal(controller.snapshot().advanced?.issue?.attempts.length,2)
  await controller.run(request)
  assert.deepEqual(calls,[false,true,true])
  assert.equal(controller.snapshot().advanced,undefined)
})

test('Preference reset requires confirmation for broader access and refuses a superseded plan',async()=>{
  const base={settings:'{"mirai.sessions.accessMode":"ask-for-approval"}',keys:'[]'}
  const request:ResetRequest={scope:'item',page:'sessions',title:'Reset',shortcuts:false,
    change:{count:1,expands:true,base,next:{settings:'{}',keys:'[]'}}}
  assert.ok(requiresResetReview(request))
  assert.equal(requiresResetReview({...request,change:{...request.change,expands:false}}),false)
  let disk=base,writes=0
  const controller=resetController(()=>disk,async()=>{
    writes++
    return {intent:'settings',operation:'preferences:save',outcome:'unchanged',cause:'EACCES',
      attempts:[{operation:'preferences:save',result:'failed'}]}
  })
  await controller.run(request)
  const prior=controller.snapshot().sessions
  assert.ok(prior)
  disk={...base,settings:'{}'}
  await controller.run(request)
  controller.dismiss(prior)
  const changed=controller.snapshot().sessions
  assert.ok(changed)
  assert.equal(changed.issue?.outcome,'changed')
  assert.equal(writes,1)
  controller.dismiss(changed)
  assert.equal(controller.snapshot().sessions,undefined)
})

test('Fontes de editor e terminal validam limites, nomes e controle sem gravar entradas inválidas',async t=>{
 const {p}=profileFixture(t)
 await p.open('{}','[]')
 for(const prefix of ['editor','terminal.integrated']){
  for(const value of [7,65,8.5,null,'13'])
   await assert.rejects(p.save('settings','{}',JSON.stringify({[prefix+'.fontSize']:value})))
  for(const value of ['','  ','Mono\nSans',null])
   await assert.rejects(p.save('settings','{}',JSON.stringify({[prefix+'.fontFamily']:value})))
  assert.equal((await p.open('{}','[]',false)).settings,'{}')
  for(const value of [8,64]){
   const valid=JSON.stringify({[prefix+'.fontSize']:value,[prefix+'.fontFamily']:'"Noto Mono", monospace'})
   assert.equal((await p.save('settings','{}',valid)).text,valid)
   await p.save('settings',valid,'{}')
  }
 }
})

test('Fontes inválidas no perfil permitem correção individual sem regravar outro valor',async t=>{
 const {p,dir}=profileFixture(t)
 const path=join(dir,'settings.json')
 const base='{"editor.fontSize":0,"terminal.integrated.fontFamily":" "}'
 writeFileSync(path,base)
 await p.open('{}','[]')
 const first=base.replace(':0',':13')
 await assert.rejects(p.save('settings',base,first.replace('" "','"\u0020  "')))
 assert.equal((await p.save('settings',base,first)).text,first)
 assert.ok(confirmsChange({doc:'settings',base,next:first},first))
 assert.equal(readFileSync(path,'utf8'),first)
 const fixed=first.replace('" "','"monospace"')
 assert.equal((await p.save('settings',first,fixed)).text,fixed)
})

test('Editor and terminal sizes require whole pixels in range and review after external changes',()=>{
 for(const name of ['editor.fontSize','terminal.integrated.fontSize']){
  for(const text of ['','0','7','8.5','65','NaN','Infinity'])assert.equal(preferenceInput(name,{text,base:'13'},'13','13').kind,'size')
  for(const text of ['8','64'])assert.deepEqual(preferenceInput(name,{text,base:'13'},'13','13'),{kind:'ready',input:Number(text)})
  assert.equal(preferenceInput(name,{text:'23',base:'13'},'20','20').kind,'changed')
  assert.deepEqual(preferenceInput(name,{text:'23',base:'20'},'20','20'),{kind:'ready',input:23})
  assert.equal(preferenceInput(name,{text:'18',base:'13'},'13','18').kind,'unchanged')
 }
})
test('Editor and terminal font families reject empty input and control characters while preserving fallback lists',()=>{
 for(const name of ['editor.fontFamily','terminal.integrated.fontFamily']){
  for(const text of ['','  ','a\tb'])assert.equal(preferenceInput(name,{text,base:'mono'},'mono','mono').kind,'family')
  const text='"JetBrains Mono", monospace'
  assert.deepEqual(preferenceInput(name,{text,base:'mono'},'mono','mono'),{kind:'ready',input:text})
 }
})

test('Sessões padrão preservam preferências alheias e rejeitam nível alterado durante escolha de modelo',async t=>{
 const {p,dir}=profileFixture(t)
 const model=defaultModelKey('claude'),effort=defaultEffortKey('claude')
 const settings={[model]:'retired',[effort]:'low','mirai.sessions.accessMode':'ask-for-approval','editor.fontSize':18}
 const base=JSON.stringify(settings)
 const next=JSON.stringify({...settings,[model]:'recent'})
 await p.open(base,'[]')
 const path=join(dir,'settings.json')
 for(const [key,value] of [[effort,'high'],[defaultModelKey('codex'),'other']] as const){
  const disk=JSON.stringify({...settings,[key]:value})
  writeFileSync(path,disk)
  if(key===effort){
   await assert.rejects(p.save('settings',base,next),{issue:{code:'deliveryStateChanged',args:[]}})
   assert.equal(readFileSync(path,'utf8'),disk)
   assert.equal(confirmsChange({doc:'settings',base,next},JSON.stringify({...settings,[model]:'recent',[key]:value})),false)
  }else{
   const result=await p.save('settings',base,next)
   assert.deepEqual(JSON.parse(result.text),{...settings,[model]:'recent',[key]:value})
  }
 }
})

test('Sessões padrão descartam apenas a tentativa confirmada e mantêm a incerteza sem reenvio',async t=>{
 const original=Object.getOwnPropertyDescriptor(globalThis,'window')
 let offline=false,writes=0
 const disk=savedProfile().settings
 const api={savePreferenceFile:async()=>{writes++;throw Error('private')},openPreferences:async()=>{
  if(offline)throw Error('private')
  return {settings:disk,keys:'[]'}
 }}
 Object.defineProperty(globalThis,'window',{configurable:true,value:{mirai:api}})
 t.after(()=>{if(original)Object.defineProperty(globalThis,'window',original);else Reflect.deleteProperty(globalThis,'window')})
 const model=defaultModelKey('codex'),effort=defaultEffortKey('codex')
 const patch={[model]:'test-model',[effort]:'low'}
 assert.equal(await changePreferences(patch),false)
 const pending=savedProfile().pending[model]
 assert.deepEqual(pending.patch,patch)
 assert.equal(pending.issue?.outcome,'unchanged')
 pending.dismiss?.()
 assert.equal(savedProfile().pending[model],undefined)
 offline=true
 assert.equal(await changePreferences(patch),false)
 assert.equal(savedProfile().pending[model].dismiss,undefined)
 pending.dismiss?.()
 assert.equal(savedProfile().pending[model].issue?.outcome,'unknown')
 offline=false
 savedProfile().pending[model].retry?.()
 await new Promise(resolve=>setImmediate(resolve))
 savedProfile().pending[model].dismiss?.()
 assert.equal(savedProfile().pending[model],undefined)
 assert.equal(savedProfile().settings,disk)
 assert.equal(writes,2)
})

test('Session default retries validate the complete selection against fresh provider data',()=>{
 const model='mirai.sessions.defaultModel.claude',effort='mirai.sessions.defaultEffort.claude'
 const previous={[model]:'initial',[effort]:'high'}
 const choice=sessionChoice(model,previous,{[model]:'replacement'})
 assert.ok(choice)
 const catalog={provider:'claude' as const,models:[{value:'replacement',displayName:'Replacement',description:'',efforts:['medium'] as const}],
  catalogRevision:'v1',catalogConfirmedAt:100,effortConfirmedAt:{replacement:100}}
 assert.equal(canRepeatChoice(choice,catalog,101),false)
 const reset=sessionChoice(model,previous,{[model]:'replacement',[effort]:undefined})
 assert.ok(reset)
 assert.equal(canRepeatChoice(reset,catalog,101),true)
 assert.equal(canRepeatChoice(reset,{...catalog,provider:'codex'},101),false)
 assert.equal(canRepeatChoice(reset,{...catalog,models:[]},101),false)
 assert.equal(canRepeatChoice(reset,catalog,4_000_000),false)
 const medium={...choice,effort:'medium'}
 assert.equal(canRepeatChoice(medium,catalog,101),true)
 assert.equal(canRepeatChoice(medium,{...catalog,effortConfirmedAt:{}},101),false)
})
test('Session field notices follow search results without absorbing unrelated setting failures',()=>{
 const agent='mirai.sessions.defaultAgent',tools='mirai.sessions.toolCalls'
 assert.equal(sessionField(agent,new Set(['mirai.sessions.defaultModel.claude'])),true)
 assert.equal(sessionField(tools,new Set([agent])),false)
 assert.equal(sessionField('mirai.sessions.archiveDays'),false)
 assert.equal(sessionField('mirai.sessions.accessMode'),true)
 assert.equal(sessionField('mirai.sessions.systemNotifications'),true)
})

import {loadGroups,storeGroups} from '../../ui/src/settings/shortcutGroups'

test('Atalhos bloqueiam combinação incompleta sem alterar nenhum dos dois documentos',async t=>{
 const {p}=profileFixture(t)
 const original=await p.open('{}','[{"command":"old","key":"F7"}]')
 for(const key of ['','Ctrl','Ctrl+','Ctrl+Shift','Ctrl+Control+A','Ctrl+Alt+','Unidentified','Ctrl+K Shift+']){
  assert.equal(validShortcut(key),false,key)
  await assert.rejects(p.savePair(original,{settings:'{"editor.fontSize":18}',keys:JSON.stringify([{command:'new',key}])}))
  assert.deepEqual(await p.open('{}','[]',false),original)
 }
 for(const key of ['+','Ctrl++','Ctrl+K Ctrl+S','F12','Ctrl+Shift+ArrowLeft'])assert.ok(validShortcut(key),key)
 const next={settings:'{}',keys:'[{"command":"-old","key":""}]'}
 await p.savePair(original,next)
 assert.deepEqual(await p.open('{}','[]',false),next)
})

test('Atalhos preservam grupos em memória se o armazenamento falhar e recuperam a leitura',t=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
 let value='{}',blocked=true
 const storage={getItem:()=>value,setItem:(_:string,text:string)=>{if(blocked)throw Error('private');value=text}}
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage})
 t.after(()=>{if(old)Object.defineProperty(globalThis,'localStorage',old);else Reflect.deleteProperty(globalThis,'localStorage')})
 assert.equal(loadGroups().problem,'read')
 const open=loadGroups(true).open
 assert.deepEqual(storeGroups(open),{open,problem:'write'})
 assert.equal(value,'{}')
 blocked=false
 assert.deepEqual(storeGroups(open),{open})
 assert.deepEqual(loadGroups(),{open})
})

test('Shortcut validation identifies missing key, malformed sequence, condition and duplicate before editing files',()=>{
 assert.equal(shortcutProblem('',false,true),'empty')
 assert.equal(shortcutProblem('Ctrl+Ctrl+M',true,false),'invalid')
 assert.equal(shortcutProblem('Ctrl+K Ctrl+M',false,true),'condition')
 assert.equal(shortcutProblem('Ctrl+K Ctrl+M',true,true),'duplicate')
 assert.equal(shortcutProblem('Ctrl+K Ctrl+M',true,false),undefined)
})
test('A lost shortcut pair is verified without retrying undo or losing the original documents',async()=>{
 const base={settings:'{}',keys:'[]'}
 const change={base,next:{...base,keys:'[{"key":"Ctrl+K","command":"test"}]'},label:'test',undo:true}
 const calls:boolean[]=[]
 const writes=shortcutRecovery(async(request,verify)=>{
  assert.equal(request,change)
  calls.push(verify)
  if(calls.length===1)throw Error('SECRET')
  if(calls.length===2)return {operation:'preferences:pair',intent:'settings',cause:'unknown',outcome:'unchanged',attempts:[]}
  return true
 })
 const inFlight=writes.run(change)
 assert.equal(await writes.run(change),false)
 assert.equal(await inFlight,false)
 writes.dismiss()
 assert.equal(writes.get()?.issue?.outcome,'unknown')
 assert.doesNotMatch(JSON.stringify(writes.get()?.issue),/SECRET/)
 assert.equal(await writes.run({...change}),false)
 assert.equal(await writes.run(change),false)
 assert.equal(writes.get()?.issue?.outcome,'unchanged')
 assert.equal(await writes.run(change),true)
 assert.equal(writes.get(),undefined)
 assert.deepEqual(calls,[false,true,false])
})
test('A concurrent edit blocks shortcut retries until the changed assignment has been reviewed',async()=>{
 const base={settings:'{}',keys:'[]'}
 const change={base,next:{...base,keys:'[ ]'},label:'test'}
 let calls=0
 const writes=shortcutRecovery(async()=>{
  calls++
  return {operation:'preferences:pair',intent:'settings',cause:'unconfirmed',outcome:'changed',attempts:[]}
 })
 await writes.run(change)
 assert.equal(await writes.run(change),false)
 assert.equal(calls,1)
 writes.dismiss()
 assert.equal(writes.get(),undefined)
})

test('Aparência preserva cor e comentário de outro campo ao retomar uma gravação',async t=>{
 const {p,dir}=profileFixture(t)
 const base='{"mirai.colors":{"accent":"#111111","text":"#EEEEEE"}}'
 const next=base.replace('#111111','#222222')
 const disk=base.replace('"text"','/* note */"text"').replace('#EEEEEE','#DDDDDD')
 await p.open(base,'[]')
 writeFileSync(join(dir,'settings.json'),disk)
 const result=await p.save('settings',base,next)
 assert.deepEqual(result.conflicts,[])
 assert.match(result.text,/note/)
 assert.deepEqual(readConfig(result.text),{'mirai.colors':{accent:'#222222',text:'#DDDDDD'}})
 assert.ok(confirmsChange({doc:'settings',base,next},result.text))
})
test('Aparência interrompe gravação sobre a mesma cor ou tema trocado no disco',async t=>{
 const {p,dir}=profileFixture(t)
 const base='{"workbench.colorTheme":"dark","mirai.colors":{"accent":"#111111"}}'
 const next=base.replace('#111111','#222222')
 await p.open(base,'[]')
 for(const disk of [base.replace('dark','light'),base.replace('#111111','#333333')]){
  writeFileSync(join(dir,'settings.json'),disk)
  assert.deepEqual((await p.save('settings',base,next)).conflicts,['mirai.colors'])
  assert.equal((await p.open('{}','[]',false)).settings,disk)
  assert.ok(!confirmsChange({doc:'settings',base,next},disk))
 }
})

test('Appearance pending fields guard palette replacement but leave unrelated colors and locale independent',()=>{
 const theme='workbench.colorTheme',accent='mirai.colors.accent',background='mirai.colors.background'
 assert.equal(appearanceBlocked(theme,[accent]),true)
 assert.equal(appearanceBlocked(background,[theme]),true)
 assert.equal(appearanceBlocked(background,[accent]),false)
 assert.equal(appearanceBlocked(accent,[accent]),true)
 assert.equal(appearanceBlocked('mirai.locale',[theme]),false)
 assert.equal(inlineAppearance(accent,new Set([background])),false)
 assert.equal(inlineAppearance(accent,new Set(['mirai.colors'])),true)
 assert.equal(inlineAppearance('mirai.activities.openPosition'),false)
})
test('Unknown themes and failed palette sampling never produce a fabricated swatch',()=>{
 assert.equal(unavailableTheme('{}'),false)
 assert.equal(unavailableTheme('{"workbench.colorTheme":"sumire-light"}'),false)
 assert.equal(unavailableTheme('{"workbench.colorTheme":"retired"}'),true)
 assert.deepEqual(readColorPreview(()=>'#12345680',()=>'#fff'),{value:'#123456',original:'#fff'})
 assert.equal(readColorPreview(()=>{throw Error('SECRET')},()=>'#fff'),undefined)
 assert.equal(readColorPreview(()=>'#123456',()=>'SECRET'),undefined)
})

import {validArchiveDays} from '@mirai/contracts'
test('Prazo de exclusão aceita o último vencimento representável e rejeita datas inválidas',()=>{
 assert.ok(validArchiveDays(100_000_000,0))
 assert.ok(!validArchiveDays(100_000_000,1))
 for(const value of [null,undefined,0,-1,0.5,Infinity,Number.MAX_SAFE_INTEGER,'15',100_000_000]){
  assert.ok(!validArchiveDays(value))
  assert.equal(invalidSetting({'mirai.sessions.archiveDays':value}),'mirai.sessions.archiveDays')
  assert.equal(sessionDefaultsFromSettings({'mirai.sessions.archiveDays':value}).archiveDays,15)
 }
})
test('Prazo de exclusão recusado mantém o valor persistido e permite reparo explícito',async t=>{
 const {p,dir}=profileFixture(t)
 const base='{"mirai.sessions.archiveDays":30,"editor.fontSize":21}'
 const invalid=base.replace('30','100000000')
 await p.open(base,'[]')
 await assert.rejects(p.save('settings',base,invalid))
 assert.equal((await p.open('{}','[]',false)).settings,base)
 writeFileSync(join(dir,'settings.json'),invalid)
 assert.equal((await p.open('{}','[]',false)).settings,invalid)
 assert.equal((await p.save('settings',invalid,base)).text,base)
})

test('Archive input only commits complete whole-day values and checks the deletion date',()=>{
 const input=(text:string,now=Date.UTC(2026,1,1))=>archiveInput({text,base:15},15,now)
 for(const text of ['',' ','0','-1','1.5','1e2','0x10','100000000'])assert.equal(input(text).kind,'invalid',text)
 assert.equal(input('015').kind,'unchanged')
 assert.deepEqual(input('1'),{kind:'ready',value:1})
 assert.equal(input('2',8.64e15-86400000).kind,'invalid')
 assert.equal(input('1',8.64e15-86400000).kind,'ready')
})
test('Archive input requires a review when an external edit changes the period before blur',()=>{
 const draft={text:'21',base:15}
 assert.equal(archiveInput(draft,30).kind,'changed')
 assert.deepEqual(archiveInput({...draft,base:30},30),{kind:'ready',value:21})
 assert.equal(archiveInput({...draft,text:'30',base:30},30).kind,'unchanged')
})

test('Avançado permite reparar a sintaxe do original e preserva comentários sem aceitar outro erro',async t=>{
 const {dir,p}=profileFixture(t)
 const broken='{ /* preserved */ "editor.fontSize": }'
 const fixed=broken.replace(': }',': 14 }')
 const path=join(dir,'settings.json')
 writeFileSync(path,broken)
 await p.open('{}','[]')
 await assert.rejects(p.save('settings',broken,broken+'!'))
 assert.equal(readFileSync(path,'utf8'),broken)
 assert.equal((await p.save('settings',broken,fixed)).text,fixed)
 assert.ok(confirmsChange({base:broken,next:fixed,doc:'settings'},fixed))
 assert.ok(!confirmsChange({base:broken,next:fixed,doc:'settings'},broken))
 assert.equal(readFileSync(path,'utf8'),fixed)
})
test('Avançado recusa uma regra incompleta antes de substituir os atalhos',async t=>{
 const {p}=profileFixture(t)
 const keys='[{"command":"first","key":"F5"}]'
 await p.open('{}',keys)
 for(const rule of [null,{}, {key:'Ctrl+',command:'test'},{key:'F1',command:'a',when:'focus &&'}]){
  await assert.rejects(p.save('keys',keys,JSON.stringify([...JSON.parse(keys),rule])))
  assert.equal((await p.open('{}','[]',false)).keys,keys)
 }
})
test('Avançado recupera a referência após falha no segundo arquivo sem alterar os arquivos ativos',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'mirai-reference-'))
 let refuse=true
 const p=new Preferences(dir,()=>{},async(path,base,next)=>{
  if(refuse&&path.endsWith('default-keybindings.json'))throw Error('denied')
  await replaceProfileFile(path,base,next)
 })
 t.after(()=>{p.close();rmSync(dir,{recursive:true,force:true})})
 const original=await p.open('{"editor.fontSize":22}','[]')
 await assert.rejects(p.writeDefaults('{}','[]'))
 refuse=false
 await p.writeDefaults('{}','[]')
 assert.equal(readFileSync(join(dir,'default-keybindings.json'),'utf8'),'[]')
 assert.deepEqual(await p.open('{}','[]',false),original)
})

test('Advanced JSONC validation locates syntax, shape, preference and shortcut errors without including document contents',()=>{
 const invalid=jsonProblem('settings','{\n "private": "SECRET",\n "editor.fontSize": @\n}')
 assert.equal(invalid?.kind,'syntax')
 assert.equal(invalid?.line,3)
 assert.doesNotMatch(JSON.stringify(invalid),/SECRET|private/)
 assert.deepEqual(jsonProblem('settings','{\n "editor.fontSize": 0\n}'),{kind:'preference',line:2,column:21,key:'editor.fontSize'})
 assert.equal(jsonProblem('keys','{}')?.kind,'shape')
 assert.deepEqual(jsonProblem('keys','[// JSONC\n {"key":42,"command":"SECRET"}\n]'),{kind:'binding',line:2,column:2})
 assert.equal(jsonProblem('keys','[{"key":"Ctrl+K","command":"test"},]'),undefined)
})
test('Advanced JSONC rejects malformed reads and keeps the edited document locked while checking an uncertain write',async()=>{
 const calls:boolean[]=[]
 let reply:unknown={settings:null}
 const document=jsonController(async()=>reply,async(file,verify)=>{
  calls.push(verify)
  assert.equal(file.base,'{}')
  assert.equal(file.text,'{"editor.fontSize":16} // local')
  if(!verify)throw Error('SECRET')
  return true
 })
 await document.open('settings',false)
 assert.equal(document.get().issue?.cause,'invalidResponse')
 reply={settings:'{}'}
 await document.open('settings',false)
 document.edit('[]')
 await document.save()
 assert.equal(document.get().problem?.kind,'shape')
 assert.deepEqual(calls,[])
 document.edit('{"editor.fontSize":16} // local')
 await document.save()
 document.close()
 document.edit('{}')
 await document.open('keys',true)
 assert.equal(document.get().issue?.outcome,'unknown')
 assert.doesNotMatch(JSON.stringify(document.get().issue),/SECRET|local|fontSize/)
 await document.save()
 assert.deepEqual(calls,[false,true])
 assert.equal(document.get().file,undefined)
})
test('Advanced JSONC reference files cannot be edited or saved and invalid references do not replace them',async()=>{
 let text='not JSON'
 const document=jsonController(async()=>({keys:text}),async()=>assert.fail('reference write'))
 await document.open('keys',true)
 assert.equal(document.get().issue?.operation,'preferences:defaults')
 assert.equal(document.get().file,undefined)
 text='[]'
 await document.open('keys',true)
 document.edit('[{}]')
 await document.save()
 assert.equal(document.get().file?.text,'[]')
})

test('Preference conflicts require explicit choices and verify an uncertain write without replay or discard',async()=>{
 const id='editor.fontSize'
 const conflict={doc:'settings' as const,base:'{"editor.fontSize":13}',next:'{"editor.fontSize":21}',disk:'{"editor.fontSize":19}',fields:[id]}
 const calls:string[]=[]
 const controller=preferenceConflictController(conflict,async(action,choices)=>{
   calls.push(action)
   assert.equal(choices[id],false)
   if(action==='apply')throw Error('SECRET')
   return undefined
 })
 await controller.run()
 assert.deepEqual(calls,[])
 controller.choose(id,false)
 const writing=controller.run()
 await controller.run()
 await writing
 assert.equal(controller.get().issue?.outcome,'unknown')
 assert.doesNotMatch(JSON.stringify(controller.get().issue),/SECRET/)
 controller.choose(id,true)
 await controller.run(true)
 assert.deepEqual(calls,['apply'])
 await controller.run()
 assert.deepEqual(calls,['apply','verify'])
})

test('Preference conflicts isolate unreadable comparisons and conceal unrecognized values',async()=>{
 const conflict={doc:'settings' as const,base:'{}',next:'{',disk:'{}',fields:['unknown']}
 assert.equal(readConflicts(conflict),undefined)
 const calls:string[]=[]
 const controller=preferenceConflictController(conflict,async action=>{
  calls.push(action)
  return undefined
 })
 assert.equal(controller.get().issue?.outcome,'unavailable')
 await controller.run()
 assert.deepEqual(calls,['refresh'])
 const item={id:'editor.fontSize',local:19,disk:20,before:13}
 assert.equal(protectedConflict('settings',item),false)
 assert.equal(protectedConflict('settings',{...item,id:'__proto__'}),true)
 assert.equal(protectedConflict('keys',{id:'rule',before:[],disk:[],local:[{command:'mirai.app.resetLayout',key:'Ctrl+K',args:['SECRET']}]}),true)
})

test('Preference conflicts require decisions for each field and refresh only after another disk change',async()=>{
 const fields=['editor.fontSize','terminal.integrated.fontSize']
 const values=(value:number)=>JSON.stringify(Object.fromEntries(fields.map(field=>[field,value])))
 const calls:string[]=[]
 const controller=preferenceConflictController({doc:'settings',fields,base:values(12),next:values(15),disk:values(18)},async(action,choices)=>{
  calls.push(action)
  assert.deepEqual(choices,{[fields[0]]:true,[fields[1]]:false})
  if(action==='apply')return {operation:'preferences:save',intent:'settings',outcome:'changed',cause:'unconfirmed',attempts:[]}
 })
 controller.choose(fields[0],true)
 await controller.run()
 assert.equal(calls.length,0)
 controller.choose(fields[1],false)
 await controller.run()
 controller.choose(fields[1],true)
 await controller.run()
 assert.deepEqual(calls,['apply','refresh'])
})

import {resolveConflict,refreshConflict,dismissConflict} from '../../ui/src/settings/profile'
test('Preference conflicts reject stale decisions and retain a second pending edit in the same section',async t=>{
 const original=Object.getOwnPropertyDescriptor(globalThis,'window')
 let writes=0
 const api={savePreferenceFile:async()=>{
  writes++
  return {text:'{"editor.fontSize":22}',conflicts:['editor.fontSize']}
 },openPreferences:async()=>({settings:'{"editor.fontSize":24}',keys:'[]'})}
 Object.defineProperty(globalThis,'window',{configurable:true,value:{mirai:api}})
 t.after(()=>{if(original)Object.defineProperty(globalThis,'window',original);else Reflect.deleteProperty(globalThis,'window')})
 const scope='advanced'
 const active=()=>savedProfile().conflicts[scope]!
 const fail=()=>assert.fail('unexpected failure')
 for(const n of [18,19])await saveProfileDocument('settings',JSON.stringify({'editor.fontSize':n}),'{}',undefined,fail,scope)
 const first=active()
 assert.match(first.next,/18/)
 await refreshConflict(scope,first,fail)
 assert.match(active().disk,/24/)
 assert.equal(await resolveConflict(scope,{'editor.fontSize':true},first,fail),false)
 assert.equal(writes,2)
 dismissConflict(scope,active())
 assert.match(active().next,/19/)
 dismissConflict(scope,active())
 assert.equal(active(),undefined)
})

test('Import preview recognizes collisions within the file without activating incomplete shortcuts',()=>{
 const keys=[{command:'a',key:'Ctrl+K'},{command:'b',key:'Ctrl+K'},{command:'b',key:''},{command:'a',key:'Ctrl+'}]
 const items=planImport('keys','[]',JSON.stringify(keys),['a','b'])
 assert.deepEqual(items.map(i=>[i.status,i.selected]),[['ready',true],['conflict',false],['unsupported',false],['unsupported',false]])
 const prefix=planImport('keys','[]',JSON.stringify([{command:'a',key:'Ctrl+K Ctrl+S'},{command:'b',key:'Ctrl+K'}]),['a','b'])
 assert.equal(prefix[1].status,'conflict')
 const text=applyPlan('keys','[]',items)
 assert.deepEqual(readConfig(text,true),[keys[0]])
 assert.equal(planImport('keys',text,JSON.stringify([keys[0]]),['a'])[0].selected,false)
})
test('Import preview preserves comments and identical settings while ignoring invalid preferences',()=>{
 const base='{/* note */"editor.fontSize":18}'
 const items=planImport('settings',base,'{"editor.fontSize":18,"terminal.integrated.fontSize":0,"editor.wordWrap":"off"}',[])
 assert.deepEqual(items.map(i=>i.selected),[false,false,true])
 assert.equal(applyPlan('settings',base,items.slice(0,2)),base)
 assert.match(applyPlan('settings',base,items),/note/)
 assert.throws(()=>planImport('settings',base,'{"editor.fontSize":}',[]))
 assert.throws(()=>planImport('keys','[]','{}',[]))
})

test('Import refuses malformed documents, keeps previous choices and never writes a no-op',async()=>{
 const base='{"editor.fontSize":14}'
 let writes=0
 const flow=importController(async(doc,input)=>({base,items:planImport(doc,base,input,[])}),async()=>{writes++;return true})
 const file=(text:string)=>({name:'settings.json',text:async()=>text})
 await flow.preview(file('{"editor.fontSize":18}'))
 await flow.save('apply')
 assert.equal(writes,0)
 flow.select(true)
 const plan=flow.get().plan
 assert.notEqual(plan?.next,base)
 await flow.preview(file('{\n "token": SECRET}'))
 assert.equal(flow.get().kind,'syntax')
 assert.equal(flow.get().position?.[0],2)
 assert.doesNotMatch(JSON.stringify(flow.get().issue),/SECRET/)
 flow.cancel()
 assert.equal(flow.get().plan,plan)
 await flow.preview(file('[]'))
 assert.equal(flow.get().kind,'shape')
 await flow.save('apply')
 assert.equal(writes,0)
})

test('Import rereads only on request and verifies unconfirmed apply and undo without replay',async()=>{
 let reads=0
 const calls:boolean[]=[]
 const flow=importController(async(doc,input)=>({base:'{}',items:planImport(doc,'{}',input,[])}),async(change,verify)=>{
  calls.push(verify)
  if(!verify)throw Error('SECRET')
  assert.equal(calls.length===2?change.base:change.next,'{}')
  return true
 })
 const file={name:'settings.json',text:async()=>{
  if(!reads++)throw Error('SECRET')
  return '{"editor.fontSize":18}'
 }}
 await flow.preview(file)
 assert.equal(flow.get().kind,'read')
 await flow.retry()
 const plan=flow.get().plan
 const writing=flow.save('apply')
 await flow.save('apply')
 await writing
 assert.equal(flow.get().issue?.outcome,'unknown')
 flow.cancel()
 await flow.preview(file)
 assert.equal(flow.get().plan,plan)
 await flow.retry()
 assert.equal(flow.get().done,'apply')
 await flow.save('undo')
 assert.equal(flow.get().issue?.outcome,'unknown')
 await flow.retry()
 assert.equal(flow.get().done,'undo')
 assert.equal(flow.get().undo,undefined)
 assert.deepEqual(calls,[false,true,false,true])
 assert.equal(reads,2)
})

import {PreferenceExports} from '../../desktop/src/preferenceExports'
test('Exportação confirma o arquivo sem reabrir diálogo e identifica alteração posterior',async t=>{
 const {dir,p}=profileFixture(t)
 await p.open('{}','[]')
 const folder=mkdtempSync(join(tmpdir(),'mirai-exports-'))
 t.after(()=>rmSync(folder,{recursive:true,force:true}))
 let prompts=0
 const manager=new PreferenceExports(dir,async name=>{prompts++;return join(folder,name)})
 const text='{"editor.fontSize":22}'
 assert.equal((await manager.save('settings',text,'one')).status,'saved')
 assert.equal(readFileSync(join(folder,'settings.json'),'utf8'),text)
 assert.equal((await manager.save('settings',text,'one')).status,'saved')
 assert.equal((await manager.save('settings','{}','one')).status,'changed')
 writeFileSync(join(folder,'settings.json'),'{}')
 assert.equal((await manager.status('one')).status,'changed')
 assert.equal((await manager.status('another')).status,'unknown')
 assert.equal(prompts,1)
 assert.equal((await p.open('{}','[]',false)).settings,'{}')
})
test('Exportação distingue cancelamento, recusa, conteúdo inválido e proteção do perfil',async t=>{
 const {dir,p}=profileFixture(t)
 const original=await p.open('{"editor.fontSize":17}','[]')
 const cancel=new PreferenceExports(dir,async()=>undefined)
 assert.equal((await cancel.save('settings','{}','cancel')).status,'cancelled')
 assert.equal((await cancel.save('keys','{}','wrong')).cause,'invalidContent')
 const profile=new PreferenceExports(dir,async name=>join(dir,name))
 assert.equal((await profile.save('settings','{}','profile')).cause,'EACCES')
 const denied=new PreferenceExports(dir,async()=>{throw Object.assign(Error('SECRET'),{code:'ENOSPC'})})
 assert.deepEqual(await denied.save('keys','[]','denied'),{status:'failed',cause:'ENOSPC'})
 assert.deepEqual(await p.open('{}','[]',false),original)
})

test('Export previews skip invalid, private and unsupported preferences and refuse stale writes',async()=>{
 let settings='{"editor.fontSize":0,"mirai.locale":"en","unrecognized":"SECRET"}'
 let writes=0
 const flow=exportController({
  read:async()=>({settings}),
  build:async(doc,text)=>exportSettings(doc,text,[]),
  write:async()=>{writes++;return {status:'cancelled'}},
  verify:async()=>{throw Error('unexpected query')}
 })
 await flow.preview('settings')
 assert.equal(flow.get().preview?.count,0)
 assert.equal(flow.get().preview?.omitted.length,3)
 await flow.save()
 settings='{"editor.fontSize":18}'
 await flow.preview('settings')
 settings='{"editor.fontSize":20}'
 await flow.save()
 assert.equal(flow.get().issue?.outcome,'changed')
 assert.equal(writes,0)
 await flow.retry()
 assert.deepEqual(JSON.parse(flow.get().preview!.text),{'editor.fontSize':20})
 await flow.save()
 assert.equal(flow.get().result,'cancelled')
 assert.equal(writes,1)
})

test('Export verifies a lost receipt on the original operation without opening another picker',async()=>{
 const writes:string[]=[],checks:string[]=[]
 const flow=exportController({
  read:async()=>({settings:'{"editor.fontSize":18}'}),
  build:async(doc,text)=>exportSettings(doc,text,[]),
  write:async(_doc,_text,id)=>{writes.push(id);throw Error('SECRET')},
  verify:async id=>{
   checks.push(id)
   if(checks.length===1)throw Error('SECRET')
   return {status:'saved'}
  }
 })
 await flow.preview('settings')
 const saving=flow.save()
 await flow.save()
 await saving
 assert.equal(flow.get().issue?.outcome,'unknown')
 assert.doesNotMatch(JSON.stringify(flow.get().issue),/SECRET/)
 await flow.preview('keys')
 assert.equal(flow.get().doc,'settings')
 await flow.retry()
 assert.equal(flow.get().result,'saved')
 assert.equal(writes.length,1)
 assert.deepEqual(checks,[writes[0],writes[0]])
})

function updateCheckFixture():UpdateSnapshot{
 return {installed:'0.2.0',revision:5,checkRevision:3,checkState:'current',deferred:false,downloadState:'idle',received:0,
  blockers:{turns:0,terminals:0,otherClient:false,unknown:true},preparing:false,actions:['check']}
}
test('Update checks require a fresh check revision after response loss and ignore unrelated progress',async()=>{
 const snapshot=updateCheckFixture()
 let incoming:(value:UpdateSnapshot)=>void=()=>{}
 let checks=0
 const flow=checkController(()=>({
  snapshot:async()=>({...snapshot}),
  subscribe:receive=>{incoming=receive;return ()=>{}},
  act:async action=>{
   assert.equal(action,'check')
   snapshot.revision++
   if(++checks===2)snapshot.checkRevision=snapshot.revision
   incoming({...snapshot})
   throw Error('SECRET')
  }
 }))
 await flow.load()
 await flow.check()
 assert.equal(flow.get().issue?.operation,'mirai:updates:check')
 const previous=flow.get().issue
 assert.doesNotMatch(JSON.stringify(previous),/SECRET/)
 snapshot.revision++
 incoming({...snapshot})
 assert.equal(flow.get().issue,previous)
 const pending=flow.check()
 await flow.check()
 await pending
 assert.equal(flow.get().issue,undefined)
 assert.equal(flow.get().state?.checkState,'current')
 assert.equal(checks,2)
 incoming({...snapshot,checkState:'unavailable',revision:1,checkRevision:1})
 assert.equal(flow.get().state?.checkState,'current')
 flow.stop()
 incoming({...snapshot,checkState:'unavailable',revision:100})
 assert.equal(flow.get().state?.checkState,'current')
})

test('Update status recovers subscription errors, rejects malformed input and respects a retry deadline',async()=>{
 let fail=true
 const snapshot=updateCheckFixture()
 snapshot.retryAt=Date.now()+60_000
 let actions=0
 const flow=checkController(()=>({
  snapshot:async()=>snapshot,
  subscribe:(_receive,onError)=>{
   if(fail)onError?.()
   return ()=>{}
  },
  act:async()=>{actions++}
 }))
 await flow.load()
 assert.equal(flow.get().kind,'subscribe')
 fail=false
 await flow.check()
 assert.equal(flow.get().issue?.cause,'rate-limit')
 await flow.check()
 assert.equal(actions,0)
 assert.throws(()=>checkedUpdate({...snapshot,installed:'SECRET'}))
 assert.throws(()=>checkedUpdate({...snapshot,checkRevision:10}))
 assert.throws(()=>checkedUpdate({...snapshot,retryAt:Infinity}))
 assert.throws(()=>checkedUpdate({...snapshot,checkState:'available'}))
 flow.stop()
})

function offerFixture():UpdateSnapshot{
 return {...updateCheckFixture(),checkState:'available',actions:['check','notes','defer','download'],
   offer:{offerId:'a'.repeat(64),size:100,version:'0.3.0',arch:'x64',platform:'linux'}}
}
test('Update actions consult the same receipt after IPC loss without repeating notes or replaying an install',async()=>{
 const state=offerFixture()
 const sent:string[]=[],checked:string[]=[]
 const flow=updateActions(()=>({
  act:async(action,offer,id)=>{
   assert.equal(action,'notes')
   assert.equal(offer,state.offer?.offerId)
   sent.push(id!)
   throw Error('SECRET')
  },
  status:async id=>{
   checked.push(id)
   if(checked.length===1)throw Error('SECRET')
   return {state,status:checked.length===2?'pending':'applied'}
  },
  snapshot:async()=>{throw Error('unexpected snapshot')}
 }))
 await flow.invoke(state,'notes')
 assert.equal(flow.get().issue?.outcome,'unknown')
 assert.doesNotMatch(JSON.stringify(flow.get().issue),/SECRET/)
 await flow.invoke(state,'notes')
 await flow.recover()
 flow.finishReview()
 assert.equal(flow.get().issue?.cause,'operationInProgress')
 await flow.recover()
 assert.equal(flow.get().issue,undefined)
 assert.equal(sent.length,1)
 assert.deepEqual(checked,[sent[0],sent[0],sent[0]])
 assert.equal(flow.allowed({...state,actions:['install'],downloadState:'ready'},'install'),false)
})

test('Diagnostics distinguish stages without serializing private request data',()=>{
 const issue={intent:'settings',operation:'preferences:save',outcome:'unknown',cause:'EACCES',
   attempts:[{operation:'preferences:save' as const,result:'failed' as const,input:'SECRET'}],
   path:'/SECRET',message:'SECRET'} as const
 for(const stage of ['archiveDays','appearance','editorFont','terminalFont','sessionDefaults','import','json','conflict'] as const){
  const result=diagnostics({...issue,attempts:[...issue.attempts]},'pt-BR','linux','review',stage)
  assert.equal(JSON.parse(result).stage,stage)
  assert.doesNotMatch(result,/SECRET/)
 }
 const project=diagnostics({intent:'saveAs',operation:'workspace.projects',outcome:'unavailable',
   cause:'unknown',attempts:[]},'en','linux','review')
 assert.equal(JSON.parse(project).incident,'workspace.projects.failed')
})

test('An expired update receipt stays unknown across offer changes until explicitly closed',async()=>{
 const state=offerFixture()
 const sent:string[]=[],checked:string[]=[]
 let snapshots=0
 const flow=updateActions(()=>({
  act:async(_,__,id)=>{sent.push(id!);throw Error('lost')},
  status:async id=>{
   checked.push(id)
   return {status:'unknown',state:checked.length<5?state:updateCheckFixture()}
  },
  snapshot:async()=>{snapshots++;return state}
 }))
 await flow.invoke(state,'notes')
 for(let i=0;i<10;i++){
  const check=flow.recover()
  flow.finishReview()
  await check
  assert.equal(flow.get().issue?.outcome,'unknown')
  await flow.invoke(state,'notes')
 }
 assert.equal(snapshots,0)
 assert.equal(sent.length,1)
 assert.deepEqual(checked,Array(11).fill(sent[0]))
 flow.finishReview()
 assert.equal(flow.get().issue,undefined)
 assert.equal(sent.length,1)
})

test('Update actions allow cancellation during a pending download and ignore the late result',async()=>{
 const state=offerFixture()
 const sent:string[]=[]
 let finish!:()=>void
 const pending=new Promise<void>(resolve=>{finish=resolve})
 const flow=updateActions(()=>({
  act:async action=>{
   sent.push(action)
   if(action==='download'){await pending;throw Error('stopped')}
  },
  status:async()=>{throw Error('unexpected query')},
  snapshot:async()=>state
 }))
 const job=flow.invoke(state,'download')
 const transfer:UpdateSnapshot={...state,revision:6,downloadState:'downloading',actions:['cancel']}
 await flow.invoke(transfer,'cancel')
 finish()
 await job
 assert.deepEqual(sent,['download','cancel'])
 assert.equal(flow.get().issue,undefined)
 assert.equal(updateFailure({...state,downloadState:'failed',failure:'space'})?.cause,'space')
 assert.equal(updateFailure({...state,prepareError:'save'})?.cause,'save')
 assert.equal(updateFailure({...state,attempt:{version:'0.3.0',result:'denied'}})?.cause,'denied')
})

test('Update action rejection after pending allows a fresh review without reissuing the command',async()=>{
 const state=offerFixture()
 let reads=0,writes=0
 const flow=updateActions(()=>({
  act:async()=>{writes++;throw Error('lost')},
  status:async()=>({state,status:++reads===1?'pending':'rejected'}),
  snapshot:async()=>state
 }))
 await flow.invoke(state,'defer')
 assert.equal(flow.get().issue?.cause,'operationInProgress')
 await flow.recover()
 assert.equal(flow.get().issue?.outcome,'unchanged')
 assert.notEqual(flow.get().issue?.cause,'operationInProgress')
 await flow.recover()
 assert.equal(flow.allowed(state,'defer'),true)
 assert.equal(writes,1)
 assert.equal(reads,2)
})

test('Terminal review verifies only an explicit receipt and rejects contradictory delivery states',async()=>{
 assert.throws(()=>checkedSubmission({}))
 assert.throws(()=>checkedSubmission({accepted:1}))
 assert.doesNotThrow(()=>checkedSubmission({accepted:true}))
 const failure=terminalFailure('terminal.submitReview','revisionUnavailable','unknown','review-id')
 const calls:Command[]=[]
 const result=await checkTerminal(async request=>{
  calls.push(request)
  return {status:'running',accepted:true,reviewPending:true}
 },env,'review-terminal',failure)
 assert.equal(result?.state,'unknown')
 assert.deepEqual(calls.map(request=>request.payload),[{id:'review-terminal',operationId:'review-id'}])
 const consumed=await checkTerminal(async()=>({status:'running',reviewPending:false}),env,'review-terminal',failure)
 assert.equal(consumed?.consumed,true)
 assert.equal(consumed?.issue.outcome,'changed')
 const retry=await checkTerminal(async()=>({status:'running',reviewPending:true}),env,'review-terminal',failure)
 assert.equal(retry?.consumed,false)
 assert.equal(retry?.issue.outcome,'unchanged')
})

import {Editor as MarkdownTestEditor} from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import {slashQuery,slashMatches,runSlash,applyBlock} from '../../ui/src/files/slashRecovery'

test('Menu de blocos · o filtro sem correspondência é normal e apagar restaura a lista',()=>{
 assert.equal(slashQuery('/'),'')
 assert.equal(slashQuery('antes /tít'),'tít')
 assert.equal(slashQuery('antes/tít'),undefined)
 assert.equal(slashQuery('antes /tít '),undefined)
 for(const label of ['Título 1','Heading 1']){
  assert.equal(slashMatches('zzz',['titulo','heading'],label),false)
  assert.equal(slashMatches('',['titulo','heading'],label),true)
  assert.equal(slashMatches('TÍT',['titulo','heading'],label),true)
 }
 assert.equal(slashMatches('cit',[],'Citação'),true)
})

test('Menu de blocos · seleção, comando ou versão divergentes impedem qualquer edição',()=>{
 const doc={}
 const open={doc,from:5,to:8,query:'h1'}
 const current={doc,from:8,to:8,token:'/h1'}
 for(const changed of [{from:7},{to:9},{from:4,to:4},{token:'/h2'},{doc:{}}]){
  let edits=0
  assert.equal(runSlash(()=>({...current,...changed}),open,()=>{edits++;return true}),'changed')
  assert.equal(edits,0)
 }
})

test('Menu de blocos · só apaga o filtro ao aplicar o bloco inteiro no Tiptap',t=>{
 const editor=new MarkdownTestEditor({element:null,extensions:[StarterKit],content:{
  type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Olá /h1'}]}]
 }})
 t.after(()=>editor.destroy())
 editor.commands.setTextSelection(8)
 const open={doc:editor.state.doc,from:5,to:8,query:'h1'}
 const snapshot=()=>{
  const {doc,selection:{from,to}}=editor.state
  return {doc,from,to,token:doc.textBetween(open.from,Math.min(doc.content.size,open.to))}
 }
 let changes=0
 editor.on('update',()=>{changes++})
 assert.equal(runSlash(snapshot,open,()=>applyBlock(editor,open,c=>c.command(()=>false))),'failed')
 assert.equal(changes,0)
 assert.equal(editor.state.doc,open.doc)
 assert.equal(editor.state.selection.from,8)
 assert.equal(runSlash(snapshot,open,()=>applyBlock(editor,open,c=>c.setHeading({level:1}))),'applied')
 assert.equal(changes,1)
 assert.equal(editor.state.doc.firstChild?.type.name,'heading')
 assert.equal(editor.state.doc.textContent,'Olá ')
})

test('Menu de blocos · perda de confirmação após edição não reaplica o comando',()=>{
 const open={doc:{},from:1,to:4,query:'h1'}
 let doc=open.doc
 let attempts=0
 const current=()=>({doc,from:4,to:4,token:'/h1'})
 const apply=()=>{attempts++;doc={};throw Error('SECRET')}
 assert.equal(runSlash(current,open,apply),'uncertain')
 assert.equal(runSlash(current,open,apply),'changed')
 assert.equal(attempts,1)
})

test('Menu de blocos · cada opção usa uma única transação sem apagar o parágrafo anterior',()=>{
 const expected=['paragraph','heading','heading','heading','bulletList','orderedList','taskList','blockquote','codeBlock','table','horizontalRule']
 assert.equal(markdownBlocks.length,expected.length)
 for(const [index,block] of markdownBlocks.entries()){
  const editor=new MarkdownTestEditor({element:null,extensions:markdownExtensions({current:{target:env,path:'menu.md'}}),
   content:'Antes\n\n/',contentType:'markdown'})
  try{
   const to=editor.state.doc.content.size-1
   editor.commands.setTextSelection(to)
   let changes=0
   editor.on('update',()=>{changes++})
   assert.equal(applyBlock(editor,{from:to-1,to},block.build),true,block.keys[0])
   assert.equal(changes,1)
   assert.equal(editor.state.doc.firstChild?.textContent,'Antes')
   assert.equal(editor.state.doc.child(1).type.name,expected[index],block.keys[0])
   assert.equal(editor.state.doc.textContent,'Antes')
  }finally{editor.destroy()}
 }
})

import {removeReassignedMetadata} from '../../ui/src/settings/keyboard'
import {restoreOutcome} from '../../ui/src/settings/shortcutRecovery'

test('Restaurar atalho · remover o vínculo rival preserva outras combinações e os dados de desfazer',()=>{
 const rule={key:'Ctrl+Alt+0',command:'app.toggleExplorer'}
 const id=assignmentId(rule)
 const other=assignmentId({...rule,key:'Ctrl+E'})
 const original={primary:id,order:[id,other],origins:{[id]:'a',[other]:'b'}}
 const meta={[rule.command]:original}
 removeReassignedMetadata(meta,{rule,id,disabled:false})
 assert.deepEqual(meta[rule.command],{order:[other],origins:{[other]:'b'}})
 assert.equal(original.primary,id)
 assert.deepEqual(original.order,[id,other])
 assert.equal(original.origins[id],'a')
 removeReassignedMetadata(meta,{rule,id:other,disabled:false})
 assert.deepEqual(meta,{})
})

test('Restaurar atalho · um terceiro comando ou outra alteração no perfil exige nova confirmação',async t=>{
 const {p,dir}=profileFixture(t)
 const base={settings:'{}',keys:'[{"command":"app.toggleExplorer","key":"Ctrl+Alt+0"}]'}
 const next={settings:'{"editor.fontSize":17}',keys:'[{"command":"app.resetLayout","key":"Ctrl+Alt+0"}]'}
 await p.open(base.settings,base.keys)
 assert.equal(restoreOutcome(base,{...base},true),'ready')
 assert.equal(restoreOutcome(base,base,false),'changed')
 for(const current of [
  {...base,keys:base.keys.slice(0,-1)+',{"command":"app.other","key":"Ctrl+Alt+0"}]'},
  {...base,settings:'{"editor.wordWrap":"on"}'}
 ]){
  writeFileSync(join(dir,'settings.json'),current.settings)
  writeFileSync(join(dir,'keybindings.json'),current.keys)
  assert.equal(restoreOutcome(base,current,true),'changed')
  const issue={operation:'preferences:pair',intent:'settings',cause:'unknown',outcome:'unknown',attempts:[]} as const
  assert.equal(restoreOutcome(base,current,true,{...issue,attempts:[]}),'unknown')
  await assert.rejects(p.savePair(base,next,true),{issue:{code:'deliveryStateChanged',args:[]}})
  assert.deepEqual(await p.open('{}','[]'),current)
 }
})

test('Restaurar atalho · recusa do segundo arquivo desfaz a primeira gravação e permite tentar outra vez',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'mirai-reassign-'))
 let denied=true
 const p=new Preferences(dir,()=>{},async(path,base,next)=>{
  if(denied&&path.endsWith('keybindings.json')&&next.includes('app.resetLayout'))throw Error('denied')
  return replaceProfileFile(path,base,next)
 })
 t.after(()=>{p.close();rmSync(dir,{recursive:true,force:true})})
 const base={settings:'{}',keys:'[{"command":"app.toggleExplorer","key":"Ctrl+Alt+0"}]'}
 const next={settings:'{"mirai.keybindingsPresentation":{"app.toggleExplorer":{"unassigned":true}}}',keys:'[{"command":"app.resetLayout","key":"Ctrl+Alt+0"}]'}
 await p.open(base.settings,base.keys)
 await assert.rejects(p.savePair(base,next,true),/denied/)
 assert.deepEqual(await p.open('{}','[]'),base)
 denied=false
 await p.savePair(base,next,true)
 assert.deepEqual(await p.open('{}','[]'),next)
})

import {pendingOutcome} from '../../ui/src/settings/shortcutRecovery'

test('Edição pendente · prioriza a verificação antes de trocar o comando ou pedir outra gravação',()=>{
 const base={settings:'{}',keys:'[]'}
 const updated={...base,keys:'[{"command":"other","key":"Ctrl+K"}]'}
 assert.equal(pendingOutcome(base,base,true,true,false),'ready')
 assert.equal(pendingOutcome(base,base,true,false,false),'invalid')
 assert.equal(pendingOutcome(base,base,true,true,true),'conflict')
 assert.equal(pendingOutcome(base,base,false,true,false),'changed')
 assert.equal(pendingOutcome(base,updated,true,true,false),'changed')
 assert.equal(pendingOutcome(base,{...base,settings:'{"editor.fontSize":19}'},true,true,false),'changed')
 const issue={operation:'preferences:pair',intent:'settings',cause:'serviceDisconnected',attempts:[]} as const
 assert.equal(pendingOutcome(base,updated,false,false,true,{...issue,attempts:[],outcome:'unknown'}),'unknown')
 assert.equal(pendingOutcome(base,base,true,true,false,{...issue,attempts:[],outcome:'unchanged'}),'unchanged')
})

test('Edição pendente · a tentativa recusada preserva o comando de origem e impede gravar outro por engano',async()=>{
 const base={settings:'{}',keys:'[]'}
 const draft={command:'app.resetLayout',key:'Ctrl+Alt+Shift+K'}
 const change={base,next:{...base,keys:JSON.stringify([draft])},label:'Layout',editor:{command:draft.command,draft}}
 const calls:boolean[]=[]
 const writes=shortcutRecovery(async(request,verify)=>{
  calls.push(verify)
  assert.equal(request,change)
  if(calls.length===1)return {operation:'preferences:pair',intent:'settings',cause:'EACCES',outcome:'unchanged',attempts:[]}
  if(!verify)throw Error('SECRET')
  return true
 })
 assert.equal(await writes.run(change),false)
 assert.equal(writes.get()?.change.editor?.draft,draft)
 assert.equal(await writes.run({...change,label:'Other'}),false)
 assert.equal(await writes.run(change),false)
 writes.dismiss()
 assert.equal(writes.get()?.change.editor?.draft,draft)
 assert.doesNotMatch(JSON.stringify(writes.get()?.issue),/SECRET|Ctrl|Layout/)
 assert.equal(await writes.run(change),true)
 assert.equal(writes.get(),undefined)
 assert.deepEqual(calls,[false,false,true])
})

test('Aprovação e pergunta · dez consultas sem recibo preservam intenção e origem sem responder de novo',async()=>{
  const calls:Command[]=[]
  const roots=['approval','question'].map(kind=>{
    const target={environmentId:'e',workspaceId:'w',sessionId:'s',conversationId:'missing-'+kind}
    const card=responseController(target,async request=>{
      calls.push(request)
      if(request.action==='chat.respond')throw Object.assign(Error('lost'),{code:'serviceDisconnected'})
      return {status:'unknown'}
    })
    return {card,target}
  })
  await roots[0].card.respond('same',{decision:'deny',message:'private'})
  await roots[1].card.respond('same',{answers:{format:['CSV']}})
  for(let i=0;i<10;i++)for(const {card} of roots){
    await card.review('same',false)
    assert.equal(card.snapshot()[0].issue?.outcome,'unknown')
  }
  const writes=calls.filter(r=>r.action==='chat.respond')
  assert.equal(writes.length,2)
  assert.notEqual(writes[0].operationId,writes[1].operationId)
  for(const {target} of roots){
    const [sent,...checks]=calls.filter(r=>r.target.conversationId===target.conversationId)
    assert.equal(checks.length,11)
    for(const check of checks){
      assert.equal(check.action,'chat.responseStatus')
      assert.deepEqual(check.payload,{...sent.payload,operationId:sent.operationId})
    }
  }
})
