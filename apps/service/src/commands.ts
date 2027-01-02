import {trashPreview} from './files/treeTrash'
import {treeChange,treeStatus} from './files/treeChanges'
import {openPulls} from './projects/pulls'
import {guide} from './sessions/baseGuidance'
import {conflictAction} from './git/conflictReceipts'
import {conflictCommand} from './git/baseConflict'
import {integrationCommand,exclusive,pendingOperation} from './git/baseIntegration'
import {preview as previewBase} from './git/basePreview'
import {baseTarget,checkBase} from './worktrees/checkBase'
import { ApplicationError, appError, parseCommand, isTarget } from "@mirai/contracts"
import { SERVICE_API_REVISION, isProviderName, type Command, type Data } from '@mirai/contracts'
import type { Store } from './storage/database'

import type { ProviderRegistry } from './providers/provider'
import { Chats } from './sessions/chats'
import {environmentCatalog} from './sessions/catalog'
import {resolveFileLink} from './files/links'
import { activityFiles, areaOf, readyCheckout, resolveInside } from './files/files'
import { checkoutDiff } from './worktrees/diff'
import { runningBuild } from './build'
import { manageFiles, revealDirectory } from './files/manage'
import { watchFiles } from './files/watch'
import { checkoutGit } from './git/actions'
import { pullRequest } from './git/github'
import { openTerminals,terminal } from './environment/terminal'
import { launchEditor } from './environment/editor'

import { initialCommit } from './projects/initialCommit'
import { catalog, projectBranches, projectRoot, syncProject, projectDetails, removeProject, saveProject } from './projects/catalog'


import { workspaceTabs } from './workspaces/tabs'
import { activityFolder, checkActivityFolder, requireActivityFolder, prepareWorkspaceRoot, verifyDirectoryWrite, workspaceRoot } from './workspaces/folder'

import { createWorkspace, renameWorkspace, workspaceName, workspaceCreation, creationError } from './workspaces/create'

import { selectActivity } from './sessions/restore'

import { addProjects, reorderProjects, retryPreparation, listWorkspaceProjects, inspectWorkspaceProjects } from './worktrees/prepare'


import { fileDraft, listDrafts } from './files/drafts'
import { queryData } from './files/query'
import { holdFile } from './files/use'
import { cleanupPolicy,setPolicy } from './lifecycle/scheduler'
import { cleanupStatus,removeTrees,preview } from './lifecycle/remove'
import { generateMemory, decideMemory, memoryState } from './lifecycle/memory'
import { archiveStatus, archived, archiveWorkspace, finishArchive, restoreWorkspace } from './lifecycle/archive'
import { deletionStatus } from './lifecycle/deletionStatus'
import { deleteWorkspace } from './lifecycle/delete'
import { archivePreview } from './lifecycle/archivePreview'
import { attachment } from './sessions/attachments'

import {Subscriptions,type UsageSources} from './providers/subscriptions'
import {providerEnvironment,providerSetupFor} from './providers/setup'
const accountUsage=new WeakMap<Store,Subscriptions>()
export function subscriptionsFor(store:Store,sources?:UsageSources){
  let usage=accountUsage.get(store)
  if(!usage){usage=new Subscriptions(sources);accountUsage.set(store,usage)}
  return usage
}

const sessions = new WeakMap<Store, Chats>()
export function chatsFor(store: Store, providers?:ProviderRegistry) {
  let chats = sessions.get(store)
  if (!chats) { chats = new Chats(store,providers); sessions.set(store, chats) }
  return chats
}

const openingTabs=new WeakMap<Store,Set<string>>()

export async function dispatch(store: Store, request: Command, owner:object=store, desktop=false): Promise<Data> {
  store.checkTarget(request)
  // The directory can disappear between the renderer check and a new operation.
  if(request.target.workspaceId && ['editor.open','worktree.retry','worktree.useLocal','workspace.addProjects'].includes(request.action))
    await requireActivityFolder(store,request.target.workspaceId)
  switch (request.action) {
    case 'providers.models':
      if(!desktop)throw appError('invalidAccess')
      return environmentCatalog(chatsFor(store),request)
    case 'providers.status':
    case 'providers.detect':
    case 'providers.login':
    case 'providers.loginStatus':
    case 'providers.loginRead':
    case 'providers.loginWrite':
    case 'providers.loginClose':
      if(!desktop)throw appError('invalidAccess')
      return providerSetupFor(store).request(request,owner)
    case 'usage.read': {
      const provider=request.payload.provider
      if(!isProviderName(provider))throw appError('unknownProvider')
      const check=()=>{
        if(request.payload.statusPanel===true&&(chatsFor(store).session(request.target).provider??'claude')!==provider)
          throw appError('agentNativeCommandContextChanged')
      }
      check()
      const subscription=await subscriptionsFor(store).read(provider,providerEnvironment(store,request.target))
      check()
      return {subscription}
    }
    case 'cleanup.policy': return cleanupPolicy(store)
    case 'cleanup.setPolicy': return setPolicy(store,request)
    case 'worktree.remove':
    case 'cleanup.confirm': return removeTrees(store,request)
    case 'cleanup.status': return cleanupStatus(store,request)
    case 'cleanup.preview': return preview(store,request.target)
    case 'draft.read': return fileDraft(store,request)
    case 'draft.list': return listDrafts(store,request)
    case 'draft.put':
    case 'draft.save':
    case 'draft.saveUntitled':
      if(request.target.workspaceId && archived(store,request.target.workspaceId))throw appError('activityArchived')
      return fileDraft(store,request)
    case 'files.held':
    case 'files.hold':
    case 'files.release': return holdFile(store,request,owner)
    case 'editor.open': {
      // A file of the activity or of a project opens with its folder, so VS Code shows the rest of the tree beside it.
      if (request.payload.path === undefined) return launchEditor(readyCheckout(store, request.target).path)
      const area = await areaOf(store, request.target)
      return launchEditor(area.base, undefined, undefined, (await resolveInside(area, request.payload.path)).full)
    }
    case 'terminal.languages':
    case 'terminal.submitReview':
    case 'terminal.rename':
    case 'terminal.status':
    case 'terminal.list':
    case 'terminal.write':
    case 'terminal.resize':
    case 'terminal.read':
    case 'terminal.cancelRead':
    case 'terminal.close': return terminal(store, request, owner)
    case 'worktree.diff': return checkoutDiff(store, request.target, request.payload.file, request.payload.staged,request.payload.inspectDiff===true)
    case 'files.resolveLink': return resolveFileLink(store,request)
    case 'data.query': return queryData(store,request)
    case 'files.save': return activityFiles(store, request)
    case 'files.list':
    case 'files.read':
    case 'files.readBinary':
      if(request.action!=='files.readBinary'&&request.payload.directoryIdentity!==true&&request.payload.confirmSave!==true&&request.payload.compareDraft!==true)
        return activityFiles(store,request)
      return activityFiles(store,request).catch((error:NodeJS.ErrnoException)=>{
        if(error instanceof ApplicationError)throw error
        if(error.code==='ENOENT'||error.code==='ENOTDIR')throw appError('fileReadMissing')
        if(error.code==='EPERM'||error.code==='EACCES')throw appError('fileReadDenied')
        throw appError('fileReadFailed')
      })
    case 'files.trashPreview': return trashPreview(store,request)
    case 'files.trashStatus':
    case 'files.nameStatus':
    case 'files.transferStatus': return treeStatus(store,request)
    case 'files.create':
    case 'files.mkdir':
    case 'files.rename':
    case 'files.move':
    case 'files.duplicate':
    case 'files.copy':
    case 'files.trash': return treeChange(store,request)
    case 'files.reveal': return manageFiles(store, request)
    case 'files.revealPath':
      if(!desktop)throw appError('invalidAccess')
      return {path:await revealDirectory(store,request.target,request.payload.path)}
    case 'files.watch': return watchFiles(store, request)
    case 'base.guide': return guide(chatsFor(store),request)
    case 'base.read':return conflictCommand(store,request)
    case 'base.resolve':return request.payload.operationId===undefined?conflictCommand(store,request):conflictAction(store,request)
    case 'base.preserve': case 'base.start': case 'base.pending': case 'base.resume': case 'base.finish': case 'base.abort':
      if(request.payload.operationId!==undefined&&request.action!=='base.start'&&
        (request.action!=='base.pending'||request.payload.action!==undefined))return conflictAction(store,request)
      return integrationCommand(store,request)
    case 'base.preview': {const {path,reference}=baseTarget(store,request.target);return {...await previewBase(path,reference)}}
    case 'base.check': {const {path,reference}=baseTarget(store,request.target);return {...await checkBase(path,reference,request.payload.remote)}}
    case 'git.status': return checkoutGit(store,request)
    case 'git.stage':
    case 'git.unstage':
    case 'git.discard':
    case 'git.commit':
    case 'git.pull':
    case 'git.push': {
      const {path}=readyCheckout(store,request.target)
      return exclusive(path,async()=>{
        if(request.target.workspaceId)await requireActivityFolder(store,request.target.workspaceId)
        if(await pendingOperation(path))throw appError('baseInProgress')
        return checkoutGit(store,request)
      })
    }
    case 'github.pr': return pullRequest(store, request)
    case 'worktree.retry':
    case 'worktree.useLocal': return retryPreparation(store,request)
    case 'workspace.projects': return request.payload.inspectRoots===true?inspectWorkspaceProjects(store,request):listWorkspaceProjects(store,request)
    case 'workspace.reorderProjects': return reorderProjects(store,request)
    case 'workspace.addProjects': return addProjects(store,request)
    case 'memory.read': {
      const id=request.target.workspaceId??''
      if(!store.sql.prepare('SELECT 1 FROM workspaces WHERE id=? AND ready=1').get(id))throw appError('activityUnavailable')
      return memoryState(store,id)
    }
    case 'memory.generate': return generateMemory(chatsFor(store),request)
    case 'memory.approve':
    case 'memory.dismiss': {
      const result=decideMemory(store,request)
      await finishArchive(chatsFor(store),request.target.workspaceId!)
      return result
    }
    case 'archive.state': return archiveStatus(store,request)
    case 'archive.preview': return archivePreview(store,request.target,request.payload.preserveFiles===true)
    case 'workspace.deletionStatus': return deletionStatus(store,request)
    case 'workspace.delete': return deleteWorkspace(store,request)
    case 'workspace.restore': return restoreWorkspace(store,request)
    case 'workspace.archive': return archiveWorkspace(chatsFor(store),request)
    case 'session.create':
    case 'terminal.create':
    case 'terminal.open': {
      // Never report a missing receipt while the directory check can still lead to creation.
      const pending=openingTabs.get(store)??new Set<string>()
      openingTabs.set(store,pending)
      const {operationId,target}=request
      if(pending.has(operationId))throw appError('operationInProgress')
      pending.add(operationId)
      try{
        if(target.workspaceId&&!store.receipt(request))await requireActivityFolder(store,target.workspaceId)
        return request.action==='session.create'?chatsFor(store).createSession(request):terminal(store,request,owner)
      }finally{pending.delete(operationId)}
    }
    case 'tabs.created': {
      // Match the complete original command against its receipt, scoped to this activity.
      // A read can neither execute a command nor recover a terminal from a different process.
      const {operationId,action,payload}=request.payload
      if(action!=='session.create' && action!=='terminal.create' && action!=='terminal.open')throw appError('invalidOperation')
      const original=parseCommand({...request,operationId,action,payload})
      const result=store.receipt(original)
      if(!result&&openingTabs.get(store)?.has(original.operationId))throw appError('operationInProgress')
      if(!result)return {status:'missing'}
      if(action==='terminal.create'||action==='terminal.open'){
        const item=openTerminals(store,request.target).find(item=>item.id===result.id)
        return item?{status:'created',result:item}:{status:'closed'}
      }
      if(!isTarget(result.target))throw appError('invalidConversationTarget')
      const session=chatsFor(store).session(result.target,true)
      return session.ended_at===null?{status:'created',result:{target:result.target}}:{status:'closed'}
    }
    case 'tabs.read':
    case 'tabs.save': return workspaceTabs(store, request)
    case 'workspace.name': return workspaceName(store,request)
    case 'workspace.rename': return renameWorkspace(store,request)
    case 'workspace.created': {
      const {operationId,payload}=request.payload
      return workspaceCreation(store,parseCommand({...request,action:'workspace.create',operationId,payload}))
    }
    case 'workspace.create': return createWorkspace(chatsFor(store),request)
    case 'workspace.checkFolder': return checkActivityFolder(store,request.target.workspaceId??'')
    case 'workspace.verifyAccess': {
      if(!request.target.workspaceId) return {path:prepareWorkspaceRoot(),writable:true}
      const path=request.target.worktreeId ? readyCheckout(store,request.target).path :
        store.sql.prepare('SELECT path FROM workspaces WHERE id=? AND ready=1').get(request.target.workspaceId)?.path
      if(typeof path!=='string') throw appError('activityUnavailable')
      verifyDirectoryWrite(path)
      return {path,writable:true}
    }
    case 'workspace.preview': {
      if (typeof request.payload.title !== 'string') throw appError('invalidTitle')
      try{return {path:activityFolder(workspaceRoot(),request.payload.title)}}
      catch(error){throw creationError(error)}
    }
    case 'catalog.list': return catalog(store)
    case 'project.branches': return projectBranches(store,request)
    case 'project.initialCommit': return initialCommit(request)
    case 'project.details': return projectDetails(store,request)
    case 'project.pulls': return openPulls(store,request)
    case 'project.fetch':
    case 'project.pull': return syncProject(store,request)
    case 'project.editor': return launchEditor((await projectRoot(store,request)).path)
    case 'project.save': return saveProject(store, request)
    case 'project.remove': return removeProject(store, request)
    case 'navigation.read': {
      const last=store.sql.prepare(`SELECT json_extract(target,'$.workspaceId') AS workspaceId
        FROM events WHERE kind='navigation.selected'
        ORDER BY json_extract(payload,'$.time') DESC,sequence DESC LIMIT 1`).get()
      return {workspaceId:last?.workspaceId??null}
    }
    case 'navigation.select': return selectActivity(chatsFor(store).store,request)
    case 'handoff.status':
    case 'handoff.confirm': case 'handoff.cancel': case 'handoff.check': return chatsFor(store).handoff(request)
    case 'handoff.prepare': return chatsFor(store).prepareHandoff(request)
    case 'session.name':
    case 'session.lifecycle': return chatsFor(store).sessionStatus(request)
    case 'session.decideTitle':
    case 'session.rename':
    case 'session.end':
    case 'session.resume': return chatsFor(store).changeSession(request)
    case 'chat.historyStatus': return chatsFor(store).historyStatus(request)
    case 'chat.allowHistory': return chatsFor(store).allowHistory(request)
    case 'chat.connectionStatus': return chatsFor(store).connectionStatus(request.target,request.payload.provider)
    case 'chat.reconnect': return chatsFor(store).reconnect(request.target,request.payload.provider)
    case 'chat.output': return chatsFor(store).output(request)
    case 'chat.attachment':
      if(request.payload.inspectAttachment!==true)chatsFor(store).session(request.target)
      return attachment(store, request)
    case 'chat.sendStatus': return chatsFor(store).sendStatus(request)
    case 'chat.stopStatus': return chatsFor(store).stopStatus(request)
    case 'chat.stop': return chatsFor(store).stop(request)
    case 'chat.responseStatus': return chatsFor(store).responseStatus(request)
    case 'chat.respond': return chatsFor(store).respond(request)
    case 'chat.models': return chatsFor(store).models(request)
    case 'chat.configurationStatus': return chatsFor(store).configurationStatus(request)
    case 'chat.configure': return chatsFor(store).configure(request)
    case 'chat.commands': return chatsFor(store).composer.commands(request)
    case 'chat.agentMcp': return chatsFor(store).composer.agentMcp(request)
    case 'chat.codexComposer': return chatsFor(store).codexComposer(request)
    case 'session.accessStatus': return chatsFor(store).accessStatus(request)
    case 'session.setAccessMode': return chatsFor(store).setAccessMode(request)
    case 'chat.queue.status':
    case 'chat.queue.remove':
    case 'chat.queue.edit':
    case 'chat.queue.resume':
    case 'chat.queue.sendNow': return chatsFor(store).queue(request)
    case 'chat.send': return chatsFor(store).send(request)
    case 'system.info':
      return { pid: process.pid, environmentId: store.environmentId, apiRevision: SERVICE_API_REVISION, build: runningBuild }
    case 'events.read':
      return { events: store.events(Number(request.payload.after ?? 0)) }
    default:
      throw appError('unknownCommand', request.action)
  }
}
